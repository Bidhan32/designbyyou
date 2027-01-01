"use strict";
const sendEmail = require("../utils/sendMail");

const messages = {
  verified:"Your ID was verified. Designer application approval is separate.",
  rejected:"Your ID was declined. Upload a clear replacement in Settings. If your designer application is pending, enter your sign-in details to update it.",
  approved:"Your designer application was approved. Verify your email if needed, then sign in to DesignByYou.",
  declined:"Your designer application was declined. Contact DesignByYou support for help."
};

// A delivery failure must not undo a committed review or repeat rewards.
module.exports = async function reviewNotice(email,decision) {
  if (!email || !messages[decision]) return;
  const text = messages[decision];
  try {
    await sendEmail({email,subject:"DesignByYou review update",text,html:"<p>"+text+"</p>"});
  } catch { console.warn("Review notification delivery failed."); }
};
