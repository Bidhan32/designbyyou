"use strict";

/*
=========================================================
DesignByYou Axios API Client
Authentication & Global Response Handling
Version 2.0
=========================================================
*/

import axios from "axios";
import { trackUpload } from "./uploadProgress.js";

/*=========================================================
API Client
=========================================================*/

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:8080/api/v1",

  timeout: 30000,
  withCredentials: true,
});

/*=========================================================
Request Interceptor
=========================================================*/

API.interceptors.request.use(
  (config) => {
    const target = new URL(API.getUri(config), window.location.origin);
    if (target.origin !== new URL(API.defaults.baseURL, window.location.origin).origin) {
      throw new Error("Unexpected API destination.");
    }
    config.headers["X-DBY-Request"] = "web";
    const csrf = localStorage.getItem("dby:csrf");
    if (csrf && !config.headers["X-CSRF-Token"]) config.headers["X-CSRF-Token"] = csrf;

    trackUpload(config);
    return config;
  },

  (error) => {
    return Promise.reject(error);
  },
);

/*=========================================================
Session Failure Codes
=========================================================*/

const INVALID_SESSION_CODES = new Set([
  "AUTHENTICATION_REQUIRED",
  "SESSION_ENDED",
  "TOKEN_EXPIRED",
  "INVALID_TOKEN",
  "SESSION_REVOKED",
  "SESSION_REFRESH_REQUIRED",
  "ACCOUNT_NOT_FOUND",
]);

/*=========================================================
Response Interceptor
=========================================================*/

API.interceptors.response.use(
  (response) => { response.config?.finishImageUpload?.(); return response; },

  (error) => {
    error.config?.finishImageUpload?.();
    const status = error.response?.status;

    const data = error.response?.data;

    const code = data?.code;

    /*-------------------------------------------------
        Maintenance Mode
        -------------------------------------------------*/

    if (status === 503 && data?.isMaintenance === true) {
      if (window.location.pathname !== "/maintenance") {
        window.location.assign("/maintenance");
      }

      return Promise.reject(error);
    }

    /*-------------------------------------------------
        Invalid / Revoked Authentication Session

        Examples:

        TOKEN_EXPIRED
        SESSION_REVOKED
        INVALID_TOKEN
        SESSION_REFRESH_REQUIRED
        ACCOUNT_NOT_FOUND
        -------------------------------------------------*/

    const sentToken = error.config?.headers?.["X-CSRF-Token"];
    const currentToken = localStorage.getItem("dby:csrf");
    if (currentToken && sentToken === currentToken && code === "ADMIN_STEP_UP_REQUIRED") {
      window.dispatchEvent(new Event("auth:admin-verification"));
    }
    if (currentToken && sentToken === currentToken &&
        ((status === 401 && INVALID_SESSION_CODES.has(code)) ||
         (status === 403 && ["ACCOUNT_SUSPENDED", "SESSION_MISMATCH"].includes(code)))) {
      localStorage.removeItem("dby:csrf");

      localStorage.removeItem("user");

      /*
            Notify AuthContext immediately.

            This avoids importing AuthContext here and
            creating a circular dependency.
            */

      window.dispatchEvent(
        new CustomEvent("auth:session-invalidated", {
          detail: {
            code,
            message: data?.message || "Your session is no longer valid.",
          },
        }),
      );
    }

    return Promise.reject(error);
  },
);

export default API;
