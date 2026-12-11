"use client";

import { AlertTriangle, FileCode2 } from "lucide-react";

export function FirebaseSetupNotice() {
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-amber-950">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-2 text-sm">
          <h3 className="font-semibold text-amber-900">
            Firebase Credentials Not Configured
          </h3>
          <p className="text-amber-800 text-xs leading-relaxed">
            Copy <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">.env.local.example</code>{" "}
            to <code className="bg-amber-100 px-1.5 py-0.5 rounded font-mono">.env.local</code> in the project root
            and enter your Firebase Web App credentials from Firebase Console, then restart the dev server.
          </p>
          <div className="bg-white/80 border border-amber-200 rounded-lg p-3 font-mono text-[11px] text-slate-700 flex items-start gap-2">
            <FileCode2 className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <pre className="overflow-x-auto leading-relaxed">
{`NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
