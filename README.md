# TenderFlow — Complete Tender Management System

A full-featured Government & Private Tender Management Web Application built with **Next.js (App Router, JavaScript)**, **Tailwind CSS**, and **Firebase (Authentication, Cloud Firestore, Storage)**.

---

## 1. Prerequisites

- Node.js 20+ and npm
- A Firebase project ([Firebase Console](https://console.firebase.google.com/))

---

## 2. Firebase Project Setup

1. Create a new Firebase project in the Firebase Console.
2. Enable **Authentication** → Sign-in method → **Email/Password**.
3. Create a **Cloud Firestore** database (Production mode recommended).
4. Enable **Firebase Storage**.
5. Register a **Web App** in Project Settings → General → Your Apps, and copy the Firebase config values.

---

## 3. Environment Configuration

Copy `.env.local.example` to `.env.local` in the project root (`d:\Tender\.env.local`) and fill in your Firebase credentials:

```env
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...
```

---

## 4. Deploy Firestore & Storage Security Rules

Install the Firebase CLI if needed (`npm install -g firebase-tools`), login, select your project, and deploy rules + composite indexes:

```bash
firebase login
firebase use --add
firebase deploy --only firestore,storage
```

This deploys:
- [firestore.rules](file:///d:/Tender/firestore.rules)
- [firestore.indexes.json](file:///d:/Tender/firestore.indexes.json)
- [storage.rules](file:///d:/Tender/storage.rules)

---

## 5. Bootstrap the First Admin User

For strict security, browser clients cannot self-assign the `ADMIN` role in Firestore Security Rules. Create your first Admin account in the Firebase Console:

1. Go to **Firebase Console → Authentication → Users → Add User** and create your admin email/password. Copy the generated **User UID**.
2. Go to **Firestore Database → Start collection → `users`** and create a document with **Document ID = `<User UID>`**:
   ```json
   {
     "uid": "<User UID>",
     "name": "System Administrator",
     "email": "admin@yourcompany.com",
     "mobile": "",
     "role": "ADMIN",
     "active": true,
     "assignedFirmIds": [],
     "assignedDepartmentIds": []
   }
   ```
3. Log in at `/login`. Once signed in as Admin, you can create all additional Managers and Employees directly inside **User Management** (`/users`).

---

## 6. Run the Application

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.
