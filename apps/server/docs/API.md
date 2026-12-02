# WhatsApp OTP Gateway — API Documentation

Comprehensive REST API documentation for the **WhatsApp OTP Gateway** backend service.

> 🚀 **Postman Collection**: A ready-to-use Postman collection is available at [`postman_collection.json`](./postman_collection.json). Simply import this file into Postman to instantly test all 18 endpoints with automatic JWT token and API key handling.

---

## 📌 Table of Contents
- [Overview & Base URL](#overview--base-url)
- [Authentication Mechanisms](#authentication-mechanisms)
- [Rate Limiting & Security](#rate-limiting--security)
- [Standard Response Formats](#standard-response-formats)
- [API Quick Reference Table](#api-quick-reference-table)
- [Endpoints](#endpoints)
  - [1. System & Health](#1-system--health)
  - [2. User Authentication](#2-user-authentication)
  - [3. Email OTP Verification](#3-email-otp-verification)
  - [4. API Key Management](#4-api-key-management)
  - [5. WhatsApp Device Sessions](#5-whatsapp-device-sessions)
  - [6. WhatsApp Dispatch & Logs](#6-whatsapp-dispatch--logs)
  - [7. OTP Message Template](#7-otp-message-template)
  - [8. Usage & Limits](#8-usage--limits)
- [End-to-End Workflow Example](#end-to-end-workflow-example)

---

## Overview & Base URL

* **Production Base URL:** `https://wapi.ars2k03.tech`
* **Default Local Base URL:** `http://localhost:3002`
* **Default Port:** `3002` (configurable via `PORT` in `.env`)
* **Data Format:** `application/json`

---

## Authentication Mechanisms

The API utilizes two distinct authentication strategies depending on the resource:

### 1. User JWT Authentication (`AuthGuard`)
Used for user account operations, session lifecycle, and dashboard management.
* **Header format:**
  ```http
  Authorization: Bearer <your_jwt_access_token>
  ```

### 2. API Key Authentication (`ApiKeyGuard`)
Used for dispatching WhatsApp messages from third-party applications, microservices, or backend workers.
* **Supported Header formats (either one):**
  ```http
  x-api-key: _ars_2k03_xxxxxxxxxxxxxxxxxxxxxxxx
  ```
  *or*
  ```http
  Authorization: Bearer _ars_2k03_xxxxxxxxxxxxxxxxxxxxxxxx
  ```

---

## Rate Limiting & Security

* **Global Rate Limit:** 30 requests per minute (`ttl: 60s`, `limit: 30`) enforced by NestJS Throttler.
* **OTP Usage Limits:** Each user can send **100 OTPs per day** and **3,000 OTPs per month** through `POST /send-otp`, counted across all of their API keys. Only successful sends count. Days and months are counted in Bangladesh time (`Asia/Dhaka`, UTC+6). See [8. Usage & Limits](#8-usage--limits).
* **Security Headers:** Powered by Helmet.
* **CORS:** Configurable via `ALLOWED_ORIGINS` (defaults to local origins and server-to-server calls).

---

## Standard Response Formats

### Successful Response (HTTP 200 / 201)
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Operation successful",
  "data": {}
}
```

### Error Response (HTTP 400 / 401 / 403 / 404 / 429 / 500)
```json
{
  "statusCode": 400,
  "message": "Detailed error message or validation failures",
  "error": "Bad Request"
}
```

### OTP Limit Reached (HTTP 429)
When a daily or monthly OTP limit is full, `POST /send-otp` returns `429` with which limit was hit and when it resets:
```json
{
  "statusCode": 429,
  "error": "Too Many Requests",
  "message": "Daily limit of 100 OTPs reached. Resets at 12:00 AM.",
  "limit": "daily",
  "resetsAt": "2026-10-15T18:00:00.000Z"
}
```
* `limit` (`"daily"` | `"monthly"`): The limit that was reached.
* `resetsAt` (ISO 8601): When that limit resets (midnight Bangladesh time, or the 1st of next month).

A `429` **without** `limit` / `resetsAt` comes from the global rate limit (30 requests/minute).

---

## API Quick Reference Table

| # | Method | Endpoint | Auth | Purpose |
| :- | :--- | :--- | :--- | :--- |
| 1 | `GET` | `/` | Public | Server health & default session status |
| 2 | `POST` | `/auth/register` | Public | Register new user & send email OTP |
| 3 | `POST` | `/auth/login` | Public | Login with credentials and receive JWT |
| 4 | `GET` | `/auth/me` | JWT | Get current authenticated user profile |
| 5 | `POST` | `/otp/send` | Public | Request a 6-digit email verification OTP |
| 6 | `POST` | `/otp/verify` | Public | Verify email OTP & activate user account |
| 7 | `POST` | `/api-keys` | JWT | Generate a new API Key |
| 8 | `GET` | `/api-keys/:userId` | JWT | List all API Keys for the user |
| 9 | `DELETE`| `/api-keys/:keyId` | JWT | Revoke / delete an API Key |
| 10 | `POST` | `/sessions/:sessionId/init` | JWT | Initialize a WhatsApp session & get QR Code |
| 11 | `GET` | `/sessions/:sessionId/status` | JWT | Check device pairing / connection status |
| 12 | `DELETE`| `/sessions/:sessionId` | JWT | Disconnect & remove WhatsApp session |
| 13 | `POST` | `/send-otp` | API Key | Send WhatsApp OTP / text to phone number |
| 14 | `GET` | `/message-logs` | JWT | Retrieve dispatched message history & logs |
| 15 | `GET` | `/otp-template` | JWT | Get your OTP message template and the default one |
| 16 | `PUT` | `/otp-template` | JWT | Create or replace your OTP message template |
| 17 | `DELETE`| `/otp-template` | JWT | Reset your OTP message template to the default |
| 18 | `GET` | `/usage` | JWT | Get daily/monthly OTP usage, limits & 30-day history |

---

## Endpoints

---

### 1. System & Health

#### `GET /`
Returns gateway health and WhatsApp connection status.

* **Auth:** Public
* **Headers:** None required

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "service": "WhatsApp OTP Gateway",
  "status": "connected",
  "timestamp": "10/14/2026, 11:35:00 AM"
}
```

---

### 2. User Authentication

#### `POST /auth/register`
Creates an unverified user account and automatically triggers a 6-digit verification code to the provided email address.

* **Auth:** Public
* **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "name": "John Doe",
    "password": "securePassword123"
  }
  ```
  * `email` (string, required): Valid email address.
  * `name` (string, optional): Full name of the user (defaults to email username).
  * `password` (string, optional): Minimum 6 characters.

**Example Response (201 Created):**
```json
{
  "statusCode": 201,
  "success": true,
  "message": "Account created. Please check your email for the 6-digit verification code.",
  "data": {
    "email": "user@example.com",
    "isVerified": false
  }
}
```

---

#### `POST /auth/login`
Authenticates user credentials and returns a JWT token. If the account is not verified, it dispatches a fresh OTP and returns a 403 Forbidden status.

* **Auth:** Public
* **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "password": "securePassword123"
  }
  ```

**Example Response (200 OK — Verified User):**
```json
{
  "statusCode": 200,
  "success": true,
  "isVerified": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": "cm2xxxxxxxxx",
      "name": "John Doe",
      "email": "user@example.com"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

**Example Response (403 Forbidden — Unverified User):**
```json
{
  "statusCode": 403,
  "success": false,
  "isVerified": false,
  "message": "Account not verified. A new 6-digit verification code has been sent to your email.",
  "data": {
    "email": "user@example.com"
  }
}
```

---

#### `GET /auth/me`
Retrieves the logged-in user profile from the JWT payload.

* **Auth:** `Bearer <token>`
* **Headers:**
  ```http
  Authorization: Bearer <token>
  ```

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "data": {
    "id": "cm2xxxxxxxxx",
    "name": "John Doe",
    "email": "user@example.com"
  }
}
```

---

### 3. Email OTP Verification

#### `POST /otp/send`
Dispatches a 6-digit verification code to the registered email address via Gmail API.

* **Auth:** Public
* **Request Body:**
  ```json
  {
    "email": "user@example.com"
  }
  ```

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Verification code sent successfully to your email"
}
```

---

#### `POST /otp/verify`
Validates the 6-digit OTP code received by email. Once verified, marks the user account as active (`isVerified: true`).

* **Auth:** Public
* **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "otp": "489201"
  }
  ```
  * `otp` (string, required): Exactly 6 numeric digits.

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Email verified successfully. You can now log in."
}
```

---

### 4. API Key Management

#### `POST /api-keys`
Generates a new secure API Key with prefix `_ars_2k03_`. The full key appears only in this response, so save it now. Only its SHA-256 hash is stored, and it cannot be retrieved later. Messages sent with the key go through the owner's connected WhatsApp device (one account = one WhatsApp).

* **Auth:** `Bearer <token>`
* **Request Body:**
  ```json
  {
    "name": "E-Commerce Production Key"
  }
  ```
  * `name` (string, optional): Key identifier/label.

**Example Response (201 Created):**
```json
{
  "statusCode": 201,
  "success": true,
  "message": "API Key generated successfully",
  "data": {
    "id": "clxxxxxxxxxxx",
    "key": "_ars_2k03_a9f1b8c2d3e4f5061728394a5b6c7d8e9f0123456789abcd",
    "keyPrefix": "_ars_2k03_a9f1b8c2",
    "name": "E-Commerce Production Key",
    "userId": "cm2xxxxxxxxx",
    "isActive": true,
    "createdAt": "2026-10-14T05:30:00.000Z",
    "lastUsedAt": null
  }
}
```

---

#### `GET /api-keys/:userId`
Lists all API keys created by the user. Only the key prefix is returned, never the full key.

* **Auth:** `Bearer <token>`
* **Path Parameter:**
  * `userId` (string): The user ID or literal string `"me"` to fetch the logged-in user's keys.

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "data": [
    {
      "id": "clxxxxxxxxxxx",
      "keyPrefix": "_ars_2k03_a9f1b8c2",
      "name": "E-Commerce Production Key",
      "userId": "cm2xxxxxxxxx",
      "isActive": true,
      "createdAt": "2026-10-14T05:30:00.000Z",
      "lastUsedAt": "2026-10-14T06:12:45.000Z"
    }
  ]
}
```

---

#### `DELETE /api-keys/:keyId`
Revokes and permanently removes an API Key.

* **Auth:** `Bearer <token>`
* **Path Parameter:**
  * `keyId` (string): The unique ID of the API key to delete.

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "API Key deleted successfully",
  "data": {
    "id": "clxxxxxxxxxxx",
    "deleted": true
  }
}
```

---

### 5. WhatsApp Device Sessions

#### `POST /sessions/:sessionId/init`
Initializes a Baileys WhatsApp multi-device connection for the given session ID and returns a QR Code string and Base64 Data URL for pairing.

* **Auth:** `Bearer <token>`
* **Path Parameter:**
  * `sessionId` (string): Unique identifier for this WhatsApp device session (e.g. `session_01`).
* **Request Body (optional):**
  ```json
  {}
  ```

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Session initialization triggered",
  "data": {
    "sessionId": "session_01",
    "status": "qr_ready",
    "qr": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
    "qrRaw": "2@b9c1d2e3f4g5...",
    "phoneNumber": null,
    "linking": false,
    "qrRefreshing": false,
    "qrExpired": false,
    "lastError": null
  }
}
```

---

#### `GET /sessions/:sessionId/status`
Polls the real-time status of the WhatsApp session (e.g., whether the QR code was scanned and the device is connected).

* **Auth:** `Bearer <token>`
* **Path Parameter:**
  * `sessionId` (string): The session ID to check.

**Connection Statuses:**
* `connecting`: Initial socket negotiation in progress.
* `qr_ready`: Waiting for the user to scan the QR code from the WhatsApp mobile app.
* `connected`: Device successfully paired and ready to transmit messages.
* `disconnected`: Session closed or logged out.

**Example Response (200 OK — Connected):**
```json
{
  "statusCode": 200,
  "success": true,
  "data": {
    "sessionId": "session_01",
    "status": "connected",
    "qr": null,
    "qrRaw": null,
    "phoneNumber": "8801700000000",
    "linking": false,
    "qrRefreshing": false,
    "qrExpired": false,
    "lastError": null
  }
}
```

---

#### `DELETE /sessions/:sessionId`
Disconnects the WhatsApp socket, removes authentication credentials from Redis/storage, and deletes the session record.

* **Auth:** `Bearer <token>`
* **Path Parameter:**
  * `sessionId` (string): The session ID to terminate.

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "Session \"session_01\" deleted successfully"
}
```

---

### 6. WhatsApp Dispatch & Logs

#### `POST /send-otp`
Sends an OTP message to the target WhatsApp number, formatted with your [OTP message template](#7-otp-message-template) (or the default template if you haven't set one). With the template's copy button turned on, the message includes a one-tap "Copy Code" button.

* **Auth:** `ApiKeyGuard` (via `x-api-key` header or `Authorization: Bearer <api_key>`)
* **Headers:**
  ```http
  x-api-key: _ars_2k03_xxxxxxxxxxxxxxxxxxxxxxxx
  Content-Type: application/json
  ```
* **Request Body:**
  ```json
  {
    "phoneNumber": "01712345678",
    "otp": "592104"
  }
  ```
  * `phoneNumber` (string, required): Recipient WhatsApp number (supports local format `01XXXXXXXXX` or international format `8801XXXXXXXXX`).
  * `otp` (string, required): The OTP code to display and embed in the copy button.

  The message is always sent from the API key owner's connected WhatsApp device. If no device is connected, the API returns `503 Service Unavailable`.

  Each successful send counts toward your daily (100) and monthly (3,000) OTP limits. When a limit is full, the API returns [`429` with `limit` and `resetsAt`](#otp-limit-reached-http-429). A failed send does not count.

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "OTP sent successfully",
  "data": {
    "messageId": "3EB0XXXXXXXXXXXX",
    "recipientJid": "8801712345678@s.whatsapp.net"
  }
}
```

---

#### `GET /message-logs`
Fetches message audit logs from the last 30 days associated with the authenticated user's API keys and WhatsApp sessions. Logs older than 30 days are deleted from the database.

* **Auth:** `Bearer <token>`
* **Headers:**
  ```http
  Authorization: Bearer <token>
  ```

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "data": [
    {
      "id": "clyxxxxxxxxxxx",
      "sessionId": "session_01",
      "apiKeyId": "clxxxxxxxxxxx",
      "recipient": "01712345678",
      "messageType": "otp",
      "messageId": "3EB0XXXXXXXXXXXX",
      "status": "sent",
      "createdAt": "2026-10-14T06:15:20.000Z"
    }
  ]
}
```

---

### 7. OTP Message Template

Each user can customize the WhatsApp message sent by `POST /send-otp`. Without a custom template, the default one is used.

**Default template:**
```json
{
  "body": "*{{code}}* is your verification code.\n\nFor your security, do not share this code.",
  "footer": "This code expires in 5 minutes",
  "showCopyButton": true,
  "copyButtonText": "Copy Code"
}
```

**Template rules:**
* `body` must contain `{{code}}` (spaces allowed: `{{ code }}`). It is replaced with the OTP. No other `{{placeholder}}` is allowed.
* `footer` cannot contain placeholders.
* Length limits (from WhatsApp): `body` 1024, `footer` 60, `copyButtonText` 20 characters.
* WhatsApp formatting like `*bold*` and `_italic_` works in `body`.

---

#### `GET /otp-template`
Returns your custom template (or `null` if you use the default) together with the default template.

* **Auth:** `Bearer <token>`

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "data": {
    "template": {
      "id": "6f1c2d3e-...",
      "userId": "a1b2c3d4-...",
      "body": "Your *Acme* login code is {{code}}",
      "footer": "Valid for 5 minutes",
      "showCopyButton": true,
      "copyButtonText": "Copy Code",
      "createdAt": "2026-10-14T06:15:20.000Z",
      "updatedAt": "2026-10-14T06:15:20.000Z"
    },
    "defaultTemplate": {
      "body": "*{{code}}* is your verification code.\n\nFor your security, do not share this code.",
      "footer": "This code expires in 5 minutes",
      "showCopyButton": true,
      "copyButtonText": "Copy Code"
    }
  }
}
```

---

#### `PUT /otp-template`
Creates or replaces your OTP message template (one per user).

* **Auth:** `Bearer <token>`
* **Request Body:**
  ```json
  {
    "body": "Your *Acme* login code is {{code}}",
    "footer": "Valid for 5 minutes",
    "showCopyButton": true,
    "copyButtonText": "Copy Code"
  }
  ```
  * `body` (string, required): Message text. Must include `{{code}}`. Max 1024 characters.
  * `footer` (string, optional): Small grey text under the message. Max 60 characters. Empty means no footer.
  * `showCopyButton` (boolean, required): Whether to add the one-tap copy button.
  * `copyButtonText` (string, optional): Button label. Max 20 characters. Defaults to `"Copy Code"`.

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "OTP template saved successfully",
  "data": {
    "id": "6f1c2d3e-...",
    "userId": "a1b2c3d4-...",
    "body": "Your *Acme* login code is {{code}}",
    "footer": "Valid for 5 minutes",
    "showCopyButton": true,
    "copyButtonText": "Copy Code",
    "createdAt": "2026-10-14T06:15:20.000Z",
    "updatedAt": "2026-10-14T06:15:20.000Z"
  }
}
```

**Error Example (400 Bad Request):**
```json
{
  "statusCode": 400,
  "message": "The message must include {{code}} where the OTP should appear",
  "error": "Bad Request"
}
```

---

#### `DELETE /otp-template`
Deletes your custom template, so the default message is sent again.

* **Auth:** `Bearer <token>`

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "message": "OTP template reset to default",
  "data": {
    "deleted": true
  }
}
```
* `deleted` is `false` if you were already using the default template.

---

### 8. Usage & Limits

#### `GET /usage`
Returns how many OTPs you have sent today and this month, your limits, when they reset, and a day-by-day history of the last 30 days.

* **Auth:** `Bearer <token>`

**Example Response (200 OK):**
```json
{
  "statusCode": 200,
  "success": true,
  "data": {
    "timezone": "Asia/Dhaka",
    "daily": {
      "used": 12,
      "limit": 100,
      "resetsAt": "2026-10-15T18:00:00.000Z"
    },
    "monthly": {
      "used": 240,
      "limit": 3000,
      "resetsAt": "2026-10-31T18:00:00.000Z"
    },
    "history": [
      { "date": "2026-09-16", "count": 0 },
      { "date": "2026-10-15", "count": 12 }
    ]
  }
}
```
* `daily` / `monthly`: Successful sends in the current Bangladesh-time day / month.
* `resetsAt` (ISO 8601): Next reset (midnight Bangladesh time, or the 1st of next month).
* `history`: One entry per day for the last 30 days, oldest first (shortened above).

---

## End-to-End Workflow Example

Follow this step-by-step sequence to get started (replace `http://localhost:3002` with `https://wapi.ars2k03.tech` in production):

### Step 1: Register an Account
```bash
curl -X POST http://localhost:3002/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "developer@example.com",
    "name": "Jane Developer",
    "password": "MyStrongPassword!23"
  }'
```

### Step 2: Verify Your Email
Check your email inbox for the 6-digit code:
```bash
curl -X POST http://localhost:3002/otp/verify \
  -H "Content-Type: application/json" \
  -d '{
    "email": "developer@example.com",
    "otp": "123456"
  }'
```

### Step 3: Login to Obtain JWT Token
```bash
curl -X POST http://localhost:3002/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "developer@example.com",
    "password": "MyStrongPassword!23"
  }'
```
*Save the returned `token` from the response.*

### Step 4: Initialize WhatsApp Device Session
```bash
curl -X POST http://localhost:3002/sessions/my_session/init \
  -H "Authorization: Bearer <YOUR_JWT_TOKEN>"
```
*Open WhatsApp on your phone > Linked Devices > Link a Device > Scan the `qr` (or terminal QR).*

### Step 5: Check Pairing Status
```bash
curl -X GET http://localhost:3002/sessions/my_session/status \
  -H "Authorization: Bearer <YOUR_JWT_TOKEN>"
```
*Wait until `"status": "connected"`.*

### Step 6: Generate an API Key
```bash
curl -X POST http://localhost:3002/api-keys \
  -H "Authorization: Bearer <YOUR_JWT_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "App Backend Key"
  }'
```
*Save the generated `key` (`_ars_2k03_...`).*

### Step 7: Send a WhatsApp OTP
```bash
curl -X POST http://localhost:3002/send-otp \
  -H "x-api-key: <YOUR_API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "phoneNumber": "01700000000",
    "otp": "942013"
  }'
```
