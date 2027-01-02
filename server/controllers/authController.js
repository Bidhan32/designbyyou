"use strict";
/**
 * =========================================================
 * DesignByYou Authentication Controller
 * Registration, Verification, Login, Session & Recovery
 * Version 3.3
 * =========================================================
 *
 * WhatsApp privacy update:
 *
 * - whatsapp_number and whatsapp_contact_enabled are private
 *   authenticated-account fields.
 * - They are returned only in authenticated login/session
 *   responses for the account owner.
 * - Registration does not require a WhatsApp number.
 * - Public user/profile exposure remains handled elsewhere
 *   and must not expose these fields.
 * =========================================================
 */
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const sendEmail = require("../utils/sendMail");
const {
  otpTemplate,
  passwordResetOtpTemplate,
} = require("../utils/emailTemplate");
/*=========================================================
Configuration
=========================================================*/
const PUBLIC_REGISTRATION_ROLES = new Set(["designer", "creator"]);
const OTP_EXPIRY_MINUTES = 10;
const BCRYPT_ROUNDS = 12;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
/*=========================================================
General Helpers
=========================================================*/
function normalizeEmail(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}
function normalizeRole(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}
function normalizeOtp(value) {
  return String(value || "").trim();
}
function optionalText(value) {
  if (value === undefined || value === null) {
    return "";
  }
  return String(value).trim();
}
function isValidEmail(email) {
  if (typeof email !== "string" || email.length < 3 || email.length > 254) {
    return false;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
function validatePassword(password) {
  if (typeof password !== "string") {
    return {
      valid: false,
      message: "Password is required.",
    };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Password must contain at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`,
    };
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    return { valid: false, message: "Password must not exceed 72 UTF-8 bytes." };
  }
  return {
    valid: true,
    message: null,
  };
}
/*=========================================================
Secure OTP Helpers
=========================================================*/
function generateOtp() {
  return crypto.randomInt(100000, 1000000).toString();
}
function generateOtpExpiry() {
  return new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);
}
/**
 * =========================================================
 * OTP Secret
 *
 * Production should use OTP_SECRET.
 *
 * During local development only, JWT_SECRET may temporarily
 * act as the fallback so development does not immediately
 * break while the environment is being configured.
 * =========================================================
 */
function getOtpSecret() {
  const otpSecret = String(process.env.OTP_SECRET || "").trim();
  if (otpSecret) {
    return otpSecret;
  }
  const environment = String(process.env.NODE_ENV || "development")
    .trim()
    .toLowerCase();
  if (environment !== "production") {
    const fallbackSecret = String(process.env.JWT_SECRET || "").trim();
    if (fallbackSecret) {
      console.warn(
        "WARNING: OTP_SECRET is not configured. JWT_SECRET is being used as the OTP HMAC secret in development.",
      );
      return fallbackSecret;
    }
  }
  throw new Error("OTP_SECRET is not configured.");
}
function hashOtp(otp) {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(String(otp))
    .digest("hex");
}
/*=========================================================
JWT Helpers
=========================================================*/
function getJwtSecret() {
  const secret = String(process.env.JWT_SECRET || "").trim();
  if (!secret) {
    throw new Error("JWT_SECRET is not configured.");
  }
  return secret;
}
const {startBrowserSession, clearBrowserSession} = require("../middlewares/browserSession");
function signIn(res, id, role, tokenVersion, factor) {
  return startBrowserSession(res, csrf =>
    require("../services/authSessions").issue(id, role, tokenVersion, getJwtSecret(), factor, csrf));
}
/*=========================================================
1. REGISTER
=========================================================*/
exports.register = async (req, res) => {
  let client = null;
  let transactionStarted = false;
  let committed = false;
  try {
    const body = req.body || {};
    const role = normalizeRole(body.role);
    const fullName = String(body.full_name || "").trim();
    const email = normalizeEmail(body.email);
    const password = body.password;
    const confirmPassword = body.confirm_password;
    /*-------------------------------------------------
    Public Registration Role Security
    -------------------------------------------------*/
    if (!PUBLIC_REGISTRATION_ROLES.has(role)) {
      return res.status(400).json({
        status: "error",
        message: "Invalid account type.",
      });
    }
    /*-------------------------------------------------
    Full Name Validation
    -------------------------------------------------*/
    if (!fullName) {
      return res.status(400).json({
        status: "error",
        message: "Full name is required.",
      });
    }
    if (fullName.length > 150) {
      return res.status(400).json({
        status: "error",
        message: "Full name is too long.",
      });
    }
    /*-------------------------------------------------
    Email Validation
    -------------------------------------------------*/
    if (!isValidEmail(email)) {
      return res.status(400).json({
        status: "error",
        message: "Please provide a valid email address.",
      });
    }
    /*-------------------------------------------------
    Password Validation
    -------------------------------------------------*/
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      return res.status(400).json({
        status: "error",
        message: passwordValidation.message,
      });
    }
    if (typeof confirmPassword !== "string" || password !== confirmPassword) {
      return res.status(400).json({
        status: "error",
        message: "Passwords do not match.",
      });
    }
    const identity = require("../services/registrationIdentity");
    const detailsError = identity.validateDetails(body, role);
    if (detailsError) return res.status(400).json({ status: "error", message: detailsError });
    let encryptedId, encryptedCertificate;
    try {
      encryptedId = identity.encrypt(await identity.validateDocument(req.files?.identityDocument?.[0], false));
      encryptedCertificate = role === "designer" ? identity.encrypt(await identity.validateDocument(req.files?.certificate?.[0], false)) : null;
    } catch (err) {
      return res.status(err.code === "IDENTITY_NOT_CONFIGURED" ? 503 : 400).json({ status: "error", message: err.code === "IDENTITY_NOT_CONFIGURED" ? "Identity review is temporarily unavailable." : err.message });
    }
    /*-------------------------------------------------
    Existing Account Check
    -------------------------------------------------*/
    const existingUser = await db.query(
      `
          SELECT
            id
          FROM users
          WHERE
            LOWER(email) =
              LOWER($1)
          LIMIT 1
        `,
      [email],
    );
    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        status: "error",
        code: "EMAIL_ALREADY_EXISTS",
        message:
          "This email is already registered. Sign in, or use 'Resend verification code' on the login page if you did not finish email verification.",
      });
    }
    /*-------------------------------------------------
    Hash Password
    -------------------------------------------------*/
    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);
    /*-------------------------------------------------
    Generate Verification OTP
    Raw OTP is sent by email.
    Only the HMAC value is stored in PostgreSQL.
    -------------------------------------------------*/
    const verificationOtp = generateOtp();
    const verificationOtpHash = hashOtp(verificationOtp);
    const verificationOtpExpires = generateOtpExpiry();
    /*-------------------------------------------------
    PostgreSQL Transaction
    db is a pg Pool. All registration transaction
    queries therefore use one checked-out connection.
    -------------------------------------------------*/
    client = await db.connect();
    await client.query("BEGIN");
    transactionStarted = true;
    /*-------------------------------------------------
    Approval Policy
    Designer -> pending
    Creator  -> approved
    -------------------------------------------------*/
    const approvalStatus = role === "designer" ? "pending" : "approved";
    /*-------------------------------------------------
    Create User
    WhatsApp is intentionally optional at registration.
    DB defaults:
    whatsapp_number = NULL
    whatsapp_contact_enabled = FALSE
    -------------------------------------------------*/
    const newUser = await client.query(
      `
          INSERT INTO users (
            id,
            full_name,
            email,
            password_hash,
            role,
            is_email_verified,
            email_verification_otp_hash,
            email_verification_otp_expires_at,
            password_reset_otp_hash,
            password_reset_otp_expires_at,
            token_version,
            approval_status,
            profile_image_url,
            whatsapp_number,
            whatsapp_contact_enabled,
            created_at,
            updated_at
          )
          VALUES (
            uuid_generate_v4(),
            $1,
            $2,
            $3,
            $4,
            FALSE,
            $5,
            $6,
            NULL,
            NULL,
            0,
            $7,
            $8,
            $9,
            $10,
            NOW(),
            NOW()
          )
          RETURNING
            id,
            full_name,
            email,
            role,
            approval_status,
            is_email_verified,
            token_version
        `,
      [
        fullName,
        email,
        hashedPassword,
        role,
        verificationOtpHash,
        verificationOtpExpires,
        approvalStatus,
        req.files?.profileImage?.[0]?.path || req.file?.path || null,
        optionalText(body.whatsapp_number) || null,
        body.whatsapp_contact_enabled === true || body.whatsapp_contact_enabled === "true",
      ],
    );
    const createdUser = newUser.rows[0];
    const userId = createdUser.id;
    if (role === "creator" && body.guest_image_id) {
      await require("../services/guestImageSignup").bind(client, req, userId);
    }
    const saveName = await require("../services/registrationNameReady")(client);
    await client.query(`INSERT INTO public.registration_identity_reviews
      (user_id, date_of_birth, city, country, phone, id_document, certificate, status${saveName ? ", registration_name" : ""})
      VALUES ($1,$2,$3,$4,$5,$6,$7,CASE WHEN $6::bytea IS NULL THEN 'not_submitted' ELSE 'pending' END${saveName ? ",$8" : ""})`, [userId, optionalText(body.date_of_birth) || null, optionalText(body.city) || null, optionalText(body.country) || null, optionalText(body.phone) || null, encryptedId, encryptedCertificate, ...(saveName ? [fullName] : [])]);
    if (role === "creator" && body.referral_code) {
      await require("../services/creatorReferrals").attachReferral(client, userId, body.referral_code);
    }
    /*=================================================
    DESIGNER PROFILE
    =================================================*/
    if (role === "designer") {
      await client.query(
        `
          INSERT INTO designer_profiles (
            user_id,
            portfolio_url,
            bio,
            address_line,
            city,
            country,
            tier,
            xp_points,
            commission_rate,
            avg_rating,
            total_completed_bookings
          )
          VALUES (
            $1,
            $2,
            $3,
            $4,
            $5,
            $6,
            'bronze',
            0,
            10.00,
            0.0,
            0
          )
        `,
        [
          userId,
          optionalText(body.portfolio_url),
          optionalText(body.bio),
          optionalText(body.address_line),
          optionalText(body.city),
          optionalText(body.country),
        ],
      );
      await client.query(
        `
          INSERT INTO designer_wallets (
            user_id,
            available_balance,
            pending_escrow_balance
          )
          VALUES (
            $1,
            0.00,
            0.00
          )
        `,
        [userId],
      );
    }
    /*=================================================
    CREATOR PROFILE
    =================================================*/
    if (role === "creator") {
      await client.query(
        `
          INSERT INTO creator_profiles (
            id,
            user_id,
            company_name,
            preferred_category,
            created_at,
            updated_at
          )
          VALUES (
            uuid_generate_v4(),
            $1,
            $2,
            $3,
            NOW(),
            NOW()
          )
        `,
        [
          userId,
          optionalText(body.company_name),
          optionalText(body.preferred_category),
        ],
      );
    }
    /*-------------------------------------------------
    Commit Registration
    -------------------------------------------------*/
    await client.query("COMMIT");
    committed = true;
    transactionStarted = false;
    /**
     * Release PostgreSQL connection before waiting for
     * external SMTP.
     */
    client.release();
    client = null;
    /*-------------------------------------------------
    Send Verification Email
    -------------------------------------------------*/
    try {
      await sendEmail({
        email,
        subject: "Verify your DesignByYou account",
        html: otpTemplate(fullName, verificationOtp),
      });
    } catch (emailError) {
      console.error("Registration verification email failed:", {
        userId,
        message: emailError.message,
      });
    }
    return res.status(201).json({
      status: "success",
      message: "Registration successful. Please verify your email.",
      userId,
      role,
      approvalStatus,
    });
  } catch (error) {
    if (transactionStarted && client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Registration rollback failed:", rollbackError);
      }
    }
    if (error?.status === 400) return res.status(400).json({status:"error",message:error.message});
    if (error?.code === "23505") {
      return res.status(409).json({
        status: "error",
        code: "EMAIL_ALREADY_EXISTS",
        message:
          "This email is already registered. Sign in, or use 'Resend verification code' on the login page if you did not finish email verification.",
      });
    }
    console.error("Registration error:", error);
    return res.status(500).json({
      status: "error",
      message: "Registration failed.",
    });
  } finally {
    client?.release?.();
    const uploadedProfile = req.files?.profileImage?.[0];
    if (!committed && uploadedProfile?.filename) {
      try { await require("cloudinary").v2.uploader.destroy(uploadedProfile.filename, { resource_type: "image", invalidate: true }); }
      catch (cleanupError) { console.error("Registration profile cleanup failed:", cleanupError?.http_code || cleanupError?.name); }
    }
  }
};
/*=========================================================
2. VERIFY EMAIL
=========================================================*/
exports.verifyEmail = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = normalizeOtp(req.body?.otp);
    if (!isValidEmail(email) || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired verification code.",
      });
    }
    const otpHash = hashOtp(otp);
    let loginChallenge = null;
    if (req.body?.login_challenge) {
      try {
        loginChallenge = jwt.verify(req.body.login_challenge, getJwtSecret(), { algorithms: ["HS256"] });
        if (loginChallenge.purpose !== "email_verification_login" || loginChallenge.email !== email ||
            !Number.isSafeInteger(loginChallenge.version) || loginChallenge.version < 0 ||
            !Number.isSafeInteger(loginChallenge.exp) || !/^[0-9a-f-]{36}$/i.test(loginChallenge.id || "")) throw new Error("Invalid challenge");
      } catch {
        return res.status(401).json({ status: "error", code: "VERIFICATION_LOGIN_EXPIRED", message: "Please sign in again to request a new verification code." });
      }
    }
    /**
     * Atomic OTP consumption.
     */
    const result = await db.query(
      `
          UPDATE users
          SET
            is_email_verified =
              TRUE,
            email_verification_otp_hash =
              NULL,
            email_verification_otp_expires_at =
              NULL,
            updated_at =
              NOW()
          WHERE
            LOWER(email) =
              LOWER($1)
            AND
            is_email_verified
              IS NOT TRUE
            AND
            email_verification_otp_hash =
              $2
            AND
            email_verification_otp_expires_at >
              NOW()
            AND ($3::uuid IS NULL OR (id = $3 AND token_version = $4))
            AND LOWER(COALESCE(approval_status::text, '')) <> 'suspended'
          RETURNING
            id,
            email,
            role,
            approval_status,
            token_version
        `,
      [email, otpHash, loginChallenge?.id || null, loginChallenge?.version ?? null],
    );
    if (result.rows.length === 0) {
      const existing = await db.query(
        `
            SELECT
              is_email_verified
            FROM users
            WHERE
              LOWER(email) =
                LOWER($1)
            LIMIT 1
          `,
        [email],
      );
      if (existing.rows[0]?.is_email_verified === true) {
        return res.status(200).json({
          status: "success",
          message: "Email is already verified.",
        });
      }
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired verification code.",
      });
    }
    const verifiedUser = result.rows[0];
    if (normalizeRole(verifiedUser.role) === "creator") {
      try { await require("../services/guestImageSignup").finish(db,verifiedUser.id); }
      catch (err) { console.warn("Guest image transfer pending",err.code || err.name); }
      try { await require("../services/creatorReferrals").processOne(verifiedUser.id); }
      catch (err) { console.error("Referral reward will be retried:", err.code || err.name); }
    }
    const designerWaiting = normalizeRole(verifiedUser.role) === "designer" && normalizeRole(verifiedUser.approval_status) !== "approved";
    return res.status(200).json({
      status: "success",
      message: designerWaiting ? "Email verified. Your designer account must be approved by an admin before you can sign in." : "Email verified successfully. You can now sign in.",
      ...(loginChallenge && !designerWaiting && ["creator", "designer"].includes(normalizeRole(result.rows[0].role))
        ? await signIn(res, result.rows[0].id, normalizeRole(result.rows[0].role), Number(result.rows[0].token_version))
        : {}),
    });
  } catch (error) {
    console.error("Email verification error:", error);
    return res.status(500).json({
      status: "error",
      message: "Email verification failed.",
    });
  }
};
/*=========================================================
3. RESEND EMAIL VERIFICATION OTP
=========================================================*/
exports.resendOtp = async (req, res) => {
  const genericResponse = {
    status: "success",
    message:
      "If email verification is required, a new verification code will be sent.",
  };
  try {
    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) {
      return res.status(200).json(genericResponse);
    }
    const userResult = await db.query(
      `
          SELECT
            id,
            full_name,
            is_email_verified
          FROM users
          WHERE
            LOWER(email) =
              LOWER($1)
          LIMIT 1
        `,
      [email],
    );
    if (userResult.rows.length === 0) {
      return res.status(200).json(genericResponse);
    }
    const user = userResult.rows[0];
    if (user.is_email_verified === true) {
      return res.status(200).json(genericResponse);
    }
    const verificationOtp = generateOtp();
    const verificationOtpHash = hashOtp(verificationOtp);
    const expires = generateOtpExpiry();
    await db.query(
      `
        UPDATE users
        SET
          email_verification_otp_hash =
            $1,
          email_verification_otp_expires_at =
            $2,
          updated_at =
            NOW()
        WHERE
          id =
            $3
      `,
      [verificationOtpHash, expires, user.id],
    );
    try {
      await sendEmail({
        email,
        subject: "Your new DesignByYou verification code",
        html: otpTemplate(user.full_name, verificationOtp),
      });
    } catch (emailError) {
      console.error("Verification resend email failed:", {
        userId: user.id,
        message: emailError.message,
      });
    }
    return res.status(200).json(genericResponse);
  } catch (error) {
    console.error("Resend verification OTP error:", error);
    return res.status(500).json({
      status: "error",
      message: "Unable to process the verification request.",
    });
  }
};
/*=========================================================
4. LOGIN
=========================================================*/
exports.login = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;
    /**
     * Keep invalid email and invalid password responses
     * identical.
     */
    if (
      !isValidEmail(email) ||
      typeof password !== "string" ||
      password.length === 0 ||
      Buffer.byteLength(password, "utf8") > 72
    ) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password.",
      });
    }
    const initialCheck = await db.query(
      `
          SELECT
            id,
            role,
            password_hash,
            approval_status,
            is_email_verified,
            token_version
          FROM users
          WHERE
            LOWER(email) =
              LOWER($1)
          LIMIT 1
        `,
      [email],
    );
    const preUser = initialCheck.rows[0];
    if (!preUser || !preUser.password_hash) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password.",
      });
    }
    const passwordMatches = await bcrypt.compare(
      password,
      preUser.password_hash,
    );
    if (!passwordMatches) {
      return res.status(401).json({
        status: "error",
        message: "Invalid email or password.",
      });
    }
    const role = normalizeRole(preUser.role);
    if (String(preUser.approval_status || "").trim().toLowerCase() === "suspended") {
      return res.status(403).json({ status: "error", code: "ACCOUNT_SUSPENDED", message: "Your account is suspended and cannot access this service." });
    }
    /**
     * Account Policy
     *
     * DESIGNER:
     * - Requires administrator approval before sign-in.
     *
     * CREATOR:
     * - Does not require administrator approval.
     * - MUST verify email before signing in.
     */
    if (["creator", "designer"].includes(role) && preUser.is_email_verified !== true) {
      return res.status(403).json({
        status: "error",
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email before signing in.",
        // This is not an access token: no tokenVersion claim. It requires a valid OTP.
        login_challenge: jwt.sign({ purpose: "email_verification_login", id: preUser.id, email,
          version: Number(preUser.token_version ?? 0) }, getJwtSecret(), { algorithm: "HS256", expiresIn: "10m" }),
      });
    }
    if (role === "designer" && normalizeRole(preUser.approval_status) !== "approved") {
      const rejected = normalizeRole(preUser.approval_status) === "rejected";
      return res.status(403).json({ status: "error", ...(normalizeRole(preUser.approval_status) === "pending" ? {
        application_challenge: jwt.sign({ version:Number(preUser.token_version ?? 0) },getJwtSecret(),
          {algorithm:"HS256",subject:preUser.id,audience:"designer-application",expiresIn:"10m"})
      } : {}), code: rejected ? "ACCOUNT_REJECTED" : "ACCOUNT_PENDING_APPROVAL", message: rejected ? "Your designer application was not approved. Please contact support." : "Your designer account is awaiting admin approval." });
    }
    let factor;
    const adminMfa = require("../services/adminMfa");
    if (adminMfa.privileged(role)) {
      const result = await adminMfa.verify(preUser.id, req.body?.authenticatorCode);
      if (result.status) return res.status(result.status).json({
        status: "error", code: "ADMIN_MFA_REQUIRED", message: result.message,
      });
      factor = result.factor;
    }
    await db.query(
      `
        UPDATE users
        SET
          last_login =
            NOW(),
          updated_at =
            NOW()
        WHERE
          id =
            $1
      `,
      [preUser.id],
    );
    let userResult;
    /*=================================================
    DESIGNER
    =================================================*/
    if (role === "designer") {
      userResult = await db.query(
        `
            SELECT
              u.id,
              u.full_name,
              u.email,
              u.role,
              u.profile_image_url,
              u.approval_status,
              u.is_email_verified,
              u.whatsapp_number,
              u.whatsapp_contact_enabled,
              u.subscription_tier,
              u.subscription_active_until,
              dp.starting_rate, dp.portfolio_url,
              dp.bio,
              dp.address_line,
              dp.city,
              dp.country,
              dp.tier,
              dp.xp_points,
              dp.avg_rating,
              dp.total_completed_bookings,
              w.available_balance,
              w.pending_payout_balance
            FROM users u
            LEFT JOIN designer_profiles dp
              ON u.id =
                dp.user_id
            LEFT JOIN designer_wallets w
              ON u.id =
                w.user_id
            WHERE
              u.id =
                $1
            LIMIT 1
          `,
        [preUser.id],
      );
    } else if (role === "creator") {
      /*=================================================
      CREATOR
      =================================================*/
      userResult = await db.query(
        `
            SELECT
              u.id,
              u.full_name,
              u.email,
              u.role,
              u.profile_image_url,
              u.approval_status,
              u.is_email_verified,
              u.whatsapp_number,
              u.whatsapp_contact_enabled,
              u.subscription_tier,
              u.subscription_active_until,
              cp.company_name,
              cp.preferred_category,
              cp.default_dimensions,
              cp.brand_guidelines_summary,
              COALESCE(
                cp.xp_points,
                0
              ) AS xp_points
            FROM users u
            LEFT JOIN creator_profiles cp
              ON u.id =
                cp.user_id
            WHERE
              u.id =
                $1
            LIMIT 1
          `,
        [preUser.id],
      );
    } else if (role === "admin" || role === "superadmin") {
      /*=================================================
      ADMIN / SUPERADMIN
      =================================================*/
      userResult = await db.query(
        `
            SELECT
              id,
              full_name,
              email,
              role,
              profile_image_url,
              approval_status,
              is_email_verified,
              whatsapp_number,
              whatsapp_contact_enabled,
              subscription_tier,
              subscription_active_until
            FROM users
            WHERE
              id =
                $1
            LIMIT 1
          `,
        [preUser.id],
      );
    } else {
      console.error("Login rejected unknown role:", {
        userId: preUser.id,
        role: preUser.role,
      });
      return res.status(403).json({
        status: "error",
        message: "This account cannot access the application.",
      });
    }
    const user = userResult.rows[0];
    if (!user) {
      return res.status(401).json({
        status: "error",
        message: "Unable to load this account.",
      });
    }
    const session = await signIn(res,
      preUser.id,
      role,
      Number(preUser.token_version ?? 0),
      factor,
    );
    return res.status(200).json({
      status: "success",
      ...session,
      user,
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({
      status: "error",
      message: "An error occurred during login.",
    });
  }
};
/*=========================================================
5. GET CURRENT SESSION (/me)
=========================================================*/
/**
 * Private authenticated owner response.
 *
 * whatsapp_number and whatsapp_contact_enabled are returned
 * here because:
 *
 * - protect has authenticated the account
 * - the query uses req.user.id
 * - this is not a public profile endpoint
 */
exports.getMe = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        status: "error",
        message: "Authentication is required.",
      });
    }
    const userId = req.user.id;
    const role = normalizeRole(req.user.role);
    let result;
    /*=================================================
    DESIGNER
    =================================================*/
    if (role === "designer") {
      result = await db.query(
        `
            SELECT
              u.id,
              u.full_name,
              u.email,
              u.role,
              u.profile_image_url,
              u.approval_status,
              u.is_email_verified,
              u.whatsapp_number,
              u.whatsapp_contact_enabled,
              u.subscription_tier,
              u.subscription_active_until,
              dp.starting_rate, dp.portfolio_url,
              dp.bio,
              dp.address_line,
              dp.city,
              dp.country,
              dp.tier,
              dp.xp_points,
              dp.avg_rating,
              dp.total_completed_bookings,
              w.available_balance,
              w.pending_payout_balance
            FROM users u
            LEFT JOIN designer_profiles dp
              ON u.id =
                dp.user_id
            LEFT JOIN designer_wallets w
              ON u.id =
                w.user_id
            WHERE
              u.id =
                $1
            LIMIT 1
          `,
        [userId],
      );
    } else if (role === "creator") {
      /*=================================================
      CREATOR
      =================================================*/
      result = await db.query(
        `
            SELECT
              u.id,
              u.full_name,
              u.email,
              u.role,
              u.profile_image_url,
              u.approval_status,
              u.is_email_verified,
              u.whatsapp_number,
              u.whatsapp_contact_enabled,
              u.subscription_tier,
              u.subscription_active_until,
              cp.company_name,
              cp.preferred_category,
              cp.default_dimensions,
              cp.brand_guidelines_summary,
              COALESCE(
                cp.xp_points,
                0
              ) AS xp_points
            FROM users u
            LEFT JOIN creator_profiles cp
              ON u.id =
                cp.user_id
            WHERE
              u.id =
                $1
            LIMIT 1
          `,
        [userId],
      );
    } else if (role === "admin" || role === "superadmin") {
      /*=================================================
      ADMIN / SUPERADMIN
      =================================================*/
      result = await db.query(
        `
            SELECT
              id,
              full_name,
              email,
              role,
              profile_image_url,
              approval_status,
              is_email_verified,
              whatsapp_number,
              whatsapp_contact_enabled,
              subscription_tier,
              subscription_active_until
            FROM users
            WHERE
              id =
                $1
            LIMIT 1
          `,
        [userId],
      );
    } else {
      return res.status(403).json({
        status: "error",
        message: "This account cannot access the application.",
      });
    }
    const user = result.rows[0];
    if (!user) {
      return res.status(404).json({
        status: "error",
        message: "User session could not be restored.",
      });
    }
    return res.status(200).json({
      status: "success",
      data: user,
    });
  } catch (error) {
    console.error("Session sync error:", error);
    return res.status(500).json({
      status: "error",
      message: "Internal server error reading session data.",
    });
  }
};
/*=========================================================
6. FORGOT PASSWORD
=========================================================*/
exports.forgotPassword = async (req, res) => {
  /**
   * Always return this outward response whether the
   * account exists or not.
   */
  const genericResponse = {
    status: "success",
    message:
      "If an account exists for that email, a password reset code will be sent.",
  };
  try {
    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) {
      return res.status(200).json(genericResponse);
    }
    const userResult = await db.query(
      `
            SELECT
              id,
              full_name
            FROM users
            WHERE
              LOWER(email) =
                LOWER($1)
            LIMIT 1
          `,
      [email],
    );
    if (userResult.rows.length === 0) {
      return res.status(200).json(genericResponse);
    }
    const user = userResult.rows[0];
    const resetOtp = generateOtp();
    const resetOtpHash = hashOtp(resetOtp);
    const expires = generateOtpExpiry();
    await db.query(
      `
          UPDATE users
          SET
            password_reset_otp_hash =
              $1,
            password_reset_otp_expires_at =
              $2,
            updated_at =
              NOW()
          WHERE
            id =
              $3
        `,
      [resetOtpHash, expires, user.id],
    );
    try {
      await sendEmail({
        email,
        subject: "DesignByYou Password Reset Code",
        html: passwordResetOtpTemplate(user.full_name, resetOtp),
      });
    } catch (emailError) {
      console.error("Password reset email failed:", {
        userId: user.id,
        message: emailError.message,
      });
    }
    return res.status(200).json(genericResponse);
  } catch (error) {
    console.error("Forgot password error:", error);
    /*
     * Preserve generic outward behavior so account
     * existence is not disclosed.
     */
    return res.status(200).json(genericResponse);
  }
};
/*=========================================================
7. RESET PASSWORD
=========================================================*/
exports.resetPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = normalizeOtp(req.body?.otp);
    const newPassword = req.body?.newPassword;
    /*-------------------------------------------------
    Input Validation
    -------------------------------------------------*/
    if (!isValidEmail(email) || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired reset code.",
      });
    }
    const passwordValidation = validatePassword(newPassword);
    if (!passwordValidation.valid) {
      return res.status(400).json({
        status: "error",
        message: passwordValidation.message,
      });
    }
    const resetOtpHash = hashOtp(otp);
    /*-------------------------------------------------
    Find Account With Valid Reset OTP
    -------------------------------------------------*/
    const userResult = await db.query(
      `
          SELECT
            id,
            password_hash
          FROM users
          WHERE
            LOWER(email) =
              LOWER($1)
            AND
            password_reset_otp_hash =
              $2
            AND
            password_reset_otp_expires_at >
              NOW()
          LIMIT 1
        `,
      [email, resetOtpHash],
    );
    if (userResult.rows.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired reset code.",
      });
    }
    const user = userResult.rows[0];
    /*-------------------------------------------------
    Prevent Reusing Current Password
    -------------------------------------------------*/
    if (user.password_hash) {
      const samePassword = await bcrypt.compare(
        newPassword,
        user.password_hash,
      );
      if (samePassword) {
        return res.status(400).json({
          status: "error",
          message:
            "Your new password must be different from your current password.",
        });
      }
    }
    const newPasswordHash = await bcrypt.hash(
      newPassword,
      BCRYPT_ROUNDS,
    );
    /*-------------------------------------------------
    Atomic Password Reset
    - Change password
    - Consume reset OTP
    - Increment token_version
    Existing JWT sessions therefore become invalid.
    -------------------------------------------------*/
    const updateResult = await db.query(
      `
          UPDATE users
          SET
            password_hash =
              $1,
            password_reset_otp_hash =
              NULL,
            password_reset_otp_expires_at =
              NULL,
            token_version =
              token_version + 1,
            updated_at =
              NOW()
          WHERE
            id =
              $2
            AND
            password_reset_otp_hash =
              $3
            AND
            password_reset_otp_expires_at >
              NOW()
          RETURNING
            id,
            token_version
        `,
      [newPasswordHash, user.id, resetOtpHash],
    );
    if (updateResult.rows.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired reset code.",
      });
    }
    clearBrowserSession(res);
    return res.status(200).json({
      status: "success",
      message:
        "Password reset successful. Please sign in with your new password.",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    return res.status(500).json({
      status: "error",
      message: "Reset password failed.",
    });
  }
};
/*=========================================================
8. LEGACY SUPERADMIN SETUP DISABLED
=========================================================*/
/**
 * There must be NO public auth route for creating an admin
 * or superadmin account.
 *
 * The temporary stub remains only so an accidentally stale
 * route cannot perform privileged account creation.
 *
 * Once you have confirmed no route references this function,
 * this export may be removed entirely.
 */
exports.setupSuperadmin = (req, res) => {
  return res.status(404).json({
    status: "fail",
    message: "Not found.",
  });
};
