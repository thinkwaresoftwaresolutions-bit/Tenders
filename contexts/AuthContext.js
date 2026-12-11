"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  getUserProfile,
  loginWithFirestoreUsers,
} from "@/services/userService";
import {
  getLocalSessionUid,
  setLocalSessionUid,
} from "@/lib/localDb";
import { USER_ROLES } from "@/constants/tenderConstants";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  const loadSessionProfile = useCallback(async (uid) => {
    if (!uid) {
      setUserProfile(null);
      setFirebaseUser(null);
      return null;
    }
    try {
      const profile = await getUserProfile(uid);
      if (!profile || profile.active === false) {
        setLocalSessionUid(null);
        setUserProfile(null);
        setFirebaseUser(null);
        return null;
      }
      setAuthError("");
      setFirebaseUser({ uid: profile.uid, email: profile.email });
      setUserProfile(profile);
      return profile;
    } catch (err) {
      setAuthError(err?.message || "Failed to load user session from Firestore.");
      setUserProfile(null);
      setFirebaseUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const uid = getLocalSessionUid();
    const timer = setTimeout(async () => {
      if (uid) {
        await loadSessionProfile(uid);
      }
      if (active) setLoading(false);
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [loadSessionProfile]);

  const login = async (email, password) => {
    setAuthError("");
    try {
      const profile = await loginWithFirestoreUsers(email, password);
      setLocalSessionUid(profile.uid);
      setFirebaseUser({ uid: profile.uid, email: profile.email });
      setUserProfile(profile);
      return profile;
    } catch (err) {
      const code = err?.code ? `${err.code}: ` : "";
      const rawMsg = err?.message || "Invalid email or password.";
      if (rawMsg.includes("Missing or insufficient permissions") || err?.code === "permission-denied") {
        throw new Error(
          `Firestore Rules Permission Error (${code}${rawMsg}). Firebase Console -> Firestore -> Rules tab me Test Mode / allow read, write publish karein.`
        );
      }
      if (rawMsg.includes("offline") || err?.code === "unavailable") {
        throw new Error(
          `Firestore Network/Offline Error (${code}${rawMsg}). Internet connection check karein aur page refresh karke retry karein.`
        );
      }
      throw new Error(`${code}${rawMsg}`);
    }
  };

  const logout = async () => {
    setLocalSessionUid(null);
    setFirebaseUser(null);
    setUserProfile(null);
    setAuthError("");
  };

  const resetPassword = async () => {
    throw new Error(
      "Password reset ke liye Administrator (Staff Management) se password update karwayein."
    );
  };

  const refreshProfile = async () => {
    const uid = getLocalSessionUid();
    if (uid) {
      await loadSessionProfile(uid);
    }
  };

  const isAdmin = userProfile?.role === USER_ROLES.ADMIN;
  const isManager = userProfile?.role === USER_ROLES.MANAGER;
  const isEmployee = userProfile?.role === USER_ROLES.EMPLOYEE;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userProfile,
        loading,
        authError,
        isConfigured: isFirebaseConfigured,
        isLocalMode: !isFirebaseConfigured,
        isAdmin,
        isManager,
        isEmployee,
        canManageMasters: isAdmin,
        canManageWorkflow: isAdmin || isManager || isEmployee,
        canManageBillsAndEmd: isAdmin || isManager || isEmployee,
        canViewReports: isAdmin || isManager,
        login,
        logout,
        resetPassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
