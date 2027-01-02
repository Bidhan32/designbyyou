import {Palette,Scissors} from "lucide-react";
import { currentTrial, trialAuthPath } from "../../guestTrial";
import GuestDesignReturn from "./GuestDesignReturn";
import { optimizeImage } from "../../components/optimizeImage.js";
"use strict";
/*
=========================================================
DesignByYou Registration Page
Creator & Designer Registration
Version 2.1 - Resume verification for existing email
=========================================================
*/
import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthField, AuthNotice, AuthSubmit } from "./AuthFields";
import { validEmail, passwordError } from "./authFlow";
import API from "../../api/axios";
import AuthLayout from "../../Layouts/AuthLayout";
/*=========================================================
Configuration
=========================================================*/
const ALLOWED_ROLES = ["creator", "designer"];
const MIN_PASSWORD_LENGTH = 8;
const MAX_PROFILE_IMAGE_SIZE = 5 * 1024 * 1024;
const ALLOWED_PROFILE_IMAGE_TYPES = new Set(["image/jpeg", "image/png"]);
/*=========================================================
Registration Page
=========================================================*/
const Register = () => {
  const navigate = useNavigate();
  const [guestImage] = useState(() => {
    const trial = currentTrial();
    return trial?.tool === "text-to-image" && !trial.owner ? trial.guestImage : null;
  });
  const [initialStyle] = useState(() =>
    (new URLSearchParams(window.location.search).get("style") || "").slice(0, 120)
  );
  const [referralCode, setReferralCode] = useState(() =>
    (new URLSearchParams(window.location.search).get("ref") || "").slice(0, 128));
  const previewUrlRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [existingEmail, setExistingEmail] = useState("");
  const [imagePreview, setImagePreview] = useState(null);
  const [formData, setFormData] = useState({
    full_name: "",
    email: "",
    password: "",
    confirm_password: "",
    date_of_birth: "",
    phone: "",
    whatsapp_number: "",
    useMobile: false,
    shareContact: false,
    identityDocument: null,
    certificate: null,
    role: "creator",
    /* Creator fields */
    company_name: "",
    preferred_category: initialStyle,
    /* Designer fields */
    portfolio_url: "",
    bio: "",
    address_line: "",
    city: "",
    country: "",
    /* Shared upload */
    profileImage: null,
  });
  /*=====================================================
    Cleanup Image Preview
    =====================================================*/
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);
  /*=====================================================
    Update Normal Field
    =====================================================*/
  const updateField = (name, value) => {
    setFormData((current) => ({
      ...current,
      [name]: value,
      ...(["phone", "whatsapp_number", "useMobile"].includes(name) ? {shareContact:false} : {}),
      ...(name === "phone" && !value.trim() ? {useMobile:false} : {}),
    }));
    if (name === "email") setExistingEmail("");
    if (error) {
      setError("");
    }
  };
  /*=====================================================
    Role Selection
    =====================================================*/
  const handleRoleChange = (role) => {
    if (!ALLOWED_ROLES.includes(role) || loading) {
      return;
    }
    setFormData((current) => ({
      ...current,
      role,
      certificate:null, portfolio_url:"", bio:"", address_line:"",
      company_name:"", preferred_category:"",
    }));
    setError("");
  };
  /*=====================================================
    Profile Image Selection
    =====================================================*/
  const handleProfileImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    /*-------------------------------------------------
        Match backend upload.js:
        allowed:
        - jpg/jpeg
        - png
        maximum:
        - 5 MB
        -------------------------------------------------*/
    if (!ALLOWED_PROFILE_IMAGE_TYPES.has(file.type)) {
      event.target.value = "";
      setError("Profile image must be a JPG, JPEG, or PNG file.");
      return;
    }
    /*
        Revoke the previous browser preview URL before
        creating another one.
        */
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const previewUrl = URL.createObjectURL(file);
    previewUrlRef.current = previewUrl;
    setImagePreview(previewUrl);
    setFormData((current) => ({
      ...current,
      profileImage: file,
    }));
    setError("");
  };
  /*=====================================================
    Normal Input Change
    =====================================================*/
  const whatsapp = (formData.useMobile ? formData.phone : formData.whatsapp_number).trim();
  const handleChange = (event) => {
    const { name, value } = event.target;
    updateField(name, value);
  };
  /*=====================================================
    Resume an existing registration without creating a
    duplicate account or sending an OTP automatically.
    The Verify page supports entering/correcting this email.
    =====================================================*/
  const handleContinueVerification = () => {
    if (loading) return;
    const email = String(existingEmail || formData.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter your registered email address first.");
      return;
    }
    try {
      sessionStorage.setItem("pending_verification_email", email);
    } catch {
      // Router state still carries the email when storage is unavailable.
    }
    navigate(trialAuthPath("/verify-otp"), {
      state: {
        email,
        message:
          "If you have not verified this email yet, enter the latest code or request a new one below.",
      },
    });
  };

  /*=====================================================
    Registration
    =====================================================*/
  const handleRegister = async (event) => {
    event.preventDefault();
    if (loading) {
      return;
    }
    setError("");
    setExistingEmail("");
    /*-------------------------------------------------
        Normalize Common Input
        -------------------------------------------------*/
    const fullName = formData.full_name.trim();
    const email = formData.email.trim().toLowerCase();
    const role = String(formData.role || "")
      .trim()
      .toLowerCase();
    /*-------------------------------------------------
        Client Validation
        Backend remains authoritative.
        -------------------------------------------------*/
    if (!fullName) {
      setError("Please enter your full name.");
      return;
    }
    if (!ALLOWED_ROLES.includes(role)) {
      setError("Please select a valid account type.");
      return;
    }
    if (!validEmail(email)) { setError("Enter a valid email address."); return; }
    const passwordIssue = passwordError(formData.password);
    if (passwordIssue) { setError(passwordIssue); return; }
    if (formData.password.length < MIN_PASSWORD_LENGTH) {
      setError(
        `Password must contain at least ${MIN_PASSWORD_LENGTH} characters.`,
      );
      return;
    }
    if (formData.password !== formData.confirm_password) {
      setError("Passwords do not match.");
      return;
    }
    function invalidOptional(id,message) {
      const input=document.getElementById("register-"+id);
      const section=input?.closest("details");
      if(section)section.open=true;
      setError(message);
      setTimeout(()=>input?.focus(),0);
    }
    if (formData.date_of_birth && formData.date_of_birth > new Date().toISOString().slice(0, 10)) { invalidOptional("birth","Enter a valid date of birth."); return; }
    if (formData.phone.trim() && !/^\+[1-9][0-9]{7,14}$/.test(formData.phone.trim())) { invalidOptional("phone","Enter your phone number with its country code, for example +9779812345678."); return; }
    if (whatsapp && !/^\+[1-9][0-9]{7,14}$/.test(whatsapp)) {
      invalidOptional("whatsapp", "Use a WhatsApp number with a country code, for example +9779812345678.");
      return;
    }
    if (role === "designer" && formData.portfolio_url.trim()) {
      try { const url = new URL(formData.portfolio_url.trim()); if (!["http:", "https:"].includes(url.protocol)) throw new Error(); }
      catch { invalidOptional("portfolio","Enter a valid portfolio link beginning with http:// or https://."); return; }
    }
    for (const [field,file] of [["id",formData.identityDocument],["certificate",role==="designer" && formData.certificate]]) {
      if (file && (!file.size || (file.type === "application/pdf" && file.size > 5 * 1024 * 1024) || !["image/jpeg","image/png","application/pdf"].includes(file.type))) {
        invalidOptional(field,"Choose a non-empty JPG, PNG or PDF for your "+(field==="id"?"ID":"certificate")+". PDFs must be 5 MB or smaller.");
        return;
      }
    }
    setLoading(true);
    try {
      /*-------------------------------------------------
            Build Multipart Request
            Only fields relevant to the selected account type
            are submitted.
            IMPORTANT:
            Do NOT manually set Content-Type here.
            The browser/Axios must generate the multipart
            boundary automatically.
            -------------------------------------------------*/
      const prepare = file => optimizeImage(file, MAX_PROFILE_IMAGE_SIZE, { allowWebP: false });
      const payload = new FormData();
      payload.append("full_name", fullName);
      payload.append("email", email);
      payload.append("password", formData.password);
      payload.append("confirm_password", formData.confirm_password);
      payload.append("role", role);
      if (guestImage && role === "creator") payload.append("guest_image_id",guestImage);
      if (role === "creator" && referralCode) payload.append("referral_code", referralCode);
      if (formData.date_of_birth) payload.append("date_of_birth", formData.date_of_birth);
      if (formData.phone.trim()) payload.append("phone", formData.phone.trim());
      if (whatsapp) {
        payload.append("whatsapp_number", whatsapp);
        payload.append("whatsapp_contact_enabled", String(formData.shareContact));
      }
      if (formData.city.trim()) payload.append("city", formData.city.trim());
      if (formData.country.trim()) payload.append("country", formData.country.trim());
      if (formData.identityDocument) payload.append("identityDocument", await prepare(formData.identityDocument));
      if (role === "designer" && formData.certificate) payload.append("certificate", await prepare(formData.certificate));
      if (formData.profileImage) {
        payload.append("profileImage", await prepare(formData.profileImage));
      }
      /*=================================================
            CREATOR
            =================================================*/
      if (role === "creator") {
        payload.append("company_name", formData.company_name.trim());
        payload.append(
          "preferred_category",
          formData.preferred_category.trim(),
        );
      }
      /*=================================================
            DESIGNER
            =================================================*/
      if (role === "designer") {
        if (formData.portfolio_url.trim()) payload.append("portfolio_url", formData.portfolio_url.trim());
        payload.append("bio", formData.bio.trim());
        payload.append("address_line", formData.address_line.trim());
      }
      const { data } = await API.post("/auth/register", payload);
      /*-------------------------------------------------
            Validate Backend Response
            -------------------------------------------------*/
      if (data?.status !== "success") {
        throw new Error("Invalid registration response.");
      }
      /*
            Store the normalized email before navigation.
            VerifyOTP also receives navigation state, but
            sessionStorage allows the verification page to
            survive a hard browser refresh.
            */
      try {
        sessionStorage.setItem("pending_verification_email", email);
      } catch {
        // Navigation state will still carry the email.
      }
      navigate(trialAuthPath("/verify-otp"), {
        replace: true,
        state: {
          email,
        },
      });
    } catch (err) {
      const status = err.response?.status;
      const responseData = err.response?.data;
      const code = responseData?.code;
      const backendMessage = responseData?.message;
      /*-------------------------------------------------
            Registration Rate Limit
            -------------------------------------------------*/
      if (status === 429 || code === "REGISTER_RATE_LIMITED") {
        setError(
          backendMessage ||
            "Too many registration attempts. Please wait before trying again.",
        );
        return;
      }
      /*-------------------------------------------------
            Existing Account
            -------------------------------------------------*/
      if (status === 409) {
        setExistingEmail(email);
        setError(
          backendMessage ||
            "This email is already registered. Sign in, or continue email verification if you did not finish registration.",
        );
        return;
      }
      /*-------------------------------------------------
            Validation Failure
            -------------------------------------------------*/
      if (status === 400) {
        setError(
          backendMessage || "Please check your registration information.",
        );
        return;
      }
      /*-------------------------------------------------
            Network Error
            -------------------------------------------------*/
      if (!err.response) {
        setError(
          "Unable to connect to the server. Please check your connection and try again.",
        );
        return;
      }
      if (import.meta.env.DEV) {
        console.error("Registration failed:", {
          status,
          code,
          message: backendMessage || err.message,
        });
      }
      setError(backendMessage || "Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };
  /*=====================================================
    Render
    =====================================================*/
  return <AuthLayout title="Create an account" subtitle="Choose how you want to use DesignByYou." step="1 of 2 · Account details">
    <form onSubmit={handleRegister} className="auth-form" noValidate aria-busy={loading}>
      <fieldset className="auth-roles" disabled={loading}><legend>I want to be…</legend>
        <div className="auth-role-options">{ALLOWED_ROLES.map(role => <label className="auth-role" key={role}>
          <span aria-hidden="true" className="role-icon">{role==="creator"?<Palette size={23}/>:<Scissors size={23}/>}</span>
          <input type="radio" name="role" value={role} checked={formData.role === role} onChange={() => handleRoleChange(role)} />
          <strong>{role === "creator" ? "Creator" : "Designer"}</strong>
          <span>{role === "creator" ? "Make designs and work with designers." : "Share a portfolio and accept bookings."}</span>
        </label>)}</div>
      </fieldset>
      {formData.role === "designer" && <p className="auth-help">Verify your email after signing up. An admin must approve your designer account before you can sign in.</p>}
      {guestImage && formData.role === "creator" && <p className="auth-help">
        Verify your email within 24 hours to keep your guest image in Text to Image history.
        The image uses 10 of your 50 starter credits, leaving 40. No new image will be generated.
      </p>}
      {referralCode && formData.role === "creator" && <p className="auth-help">You were invited by a creator. After email verification and ID approval, you can receive 5 reward points. <button type="button" className="underline" onClick={() => setReferralCode("")}>Remove referral</button></p>}
      <AuthField id="register-name" label="Full name" name="full_name" value={formData.full_name} onChange={handleChange} autoComplete="name" maxLength={150} required disabled={loading} />
      <AuthField id="register-email" label="Email address" name="email" type="email" value={formData.email} onChange={handleChange} autoComplete="email" inputMode="email" placeholder="you@example.com" required disabled={loading} />
      <AuthField id="register-password" label="Password" name="password" type="password" value={formData.password} onChange={handleChange} autoComplete="new-password" hint="Use at least 8 characters. Longer passwords with uncommon words are easier to remember." required disabled={loading} />
      <AuthField id="register-confirm" label="Confirm password" name="confirm_password" type="password" value={formData.confirm_password} onChange={handleChange} autoComplete="new-password" required disabled={loading} />
      <details className="auth-details"><summary>Contact and verification details (optional)</summary><div className="auth-stack">
        <p className="auth-help">You can skip all of these fields. {formData.role === "creator" ? "Referral rewards require an approved ID." : "Your application still needs admin approval."}</p>
      <AuthField id="register-birth" label="Date of birth" name="date_of_birth" type="date" value={formData.date_of_birth} onChange={handleChange} disabled={loading} />
      <AuthField id="register-phone" label="Phone number" name="phone" type="tel" value={formData.phone} onChange={handleChange} autoComplete="tel" placeholder="+9779812345678" disabled={loading} />
      {formData.phone.trim() && <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={formData.useMobile} disabled={loading}
          onChange={e => updateField("useMobile", e.target.checked)} />
        Use this mobile number for WhatsApp
      </label>}
      {!formData.useMobile && <AuthField id="register-whatsapp" label="WhatsApp number (optional)" name="whatsapp_number"
        type="tel" value={formData.whatsapp_number} onChange={handleChange} autoComplete="off" placeholder="+9779812345678" disabled={loading} />}
      {whatsapp && <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={formData.shareContact} disabled={loading}
          onChange={e => updateField("shareContact", e.target.checked)} />
        Share my WhatsApp number with my booking partners after acceptance, including completed bookings. I can turn this off in Settings.
      </label>}
      <AuthField id="register-city" label="City" name="city" value={formData.city} onChange={handleChange} maxLength={100} autoComplete="address-level2" disabled={loading} />
      <AuthField id="register-country" label="Country" name="country" value={formData.country} onChange={handleChange} maxLength={100} autoComplete="country-name" disabled={loading} />
      <AuthField id="register-id" label="Identity document" type="file" name="identityDocument" accept="image/jpeg,image/png,application/pdf" onChange={event => updateField("identityDocument", event.target.files?.[0] || null)} disabled={loading} hint="JPG, PNG or PDF. PDFs up to 5 MB. Reviewed privately by the admin." />
      {formData.role === "designer" && <>
        <AuthField id="register-portfolio" label="Portfolio link" name="portfolio_url" type="url" maxLength={2048} value={formData.portfolio_url} onChange={handleChange} autoComplete="url" placeholder="https://" disabled={loading} />
        <AuthField id="register-certificate" label="Certificate of completion (optional)" type="file" name="certificate" accept="image/jpeg,image/png,application/pdf" onChange={event => updateField("certificate", event.target.files?.[0] || null)} disabled={loading} hint="JPG, PNG or PDF. PDFs up to 5 MB." />
      </>}
      </div></details>
      <details className="auth-details" open={Boolean(initialStyle)}><summary>Profile details (optional)</summary><div className="auth-stack">
        <p className="auth-help">You can add these now or complete your profile later.</p>
        <AuthField id="register-photo" label="Profile photo" type="file" name="profileImage" accept=".jpg,.jpeg,.png,image/jpeg,image/png" onChange={handleProfileImage} disabled={loading} hint="JPG or PNG. Large photos are optimized automatically." />
        {imagePreview && <img src={imagePreview} className="auth-preview" alt="Selected profile photo" />}
        {formData.role === "creator" ? <>
          <AuthField id="register-company" label="Company or brand" name="company_name" value={formData.company_name} onChange={handleChange} autoComplete="organization" disabled={loading} />
          <AuthField id="register-category" label="Design interests" name="preferred_category" value={formData.preferred_category} onChange={handleChange} placeholder="For example, streetwear" disabled={loading} />
        </> : <>
          <AuthField id="register-address" label="Street address" name="address_line" value={formData.address_line} onChange={handleChange} autoComplete="street-address" disabled={loading} />
          <div className="auth-field"><label htmlFor="register-bio">About your work</label><textarea id="register-bio" name="bio" rows={3} className="auth-control" value={formData.bio} onChange={handleChange} disabled={loading} /></div>
        </>}
      </div></details>
      <AuthNotice error>{error}</AuthNotice>
      {existingEmail && <div className="auth-stack"><p className="auth-help">Already registered? Sign in, or finish verifying your email.</p>
        <div className="auth-row"><Link to={trialAuthPath("/login")} state={{ email: existingEmail }} className="auth-link">Sign in</Link><button type="button" className="auth-link" disabled={loading} onClick={handleContinueVerification}>Verify email</button></div>
      </div>}
      <AuthSubmit busy={loading} busyLabel="Creating account…">Create account</AuthSubmit>
      <GuestDesignReturn busy={loading} />
      <p className="auth-help">Next, enter the verification code sent to your email.</p>
      <p className="auth-divider">Already have an account? <Link to={trialAuthPath("/login")} className="auth-link">Sign in</Link></p>
    </form>
  </AuthLayout>;
};
export default Register;
