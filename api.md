# Online Chat Backend and API Reference

This document describes the backend as implemented in the current source code. It covers setup, authentication, validation, file transfer, every HTTP endpoint, Socket.IO events, and important implementation caveats.

## Service overview

| Item | Value |
|---|---|
| HTTP server | `http://localhost:5000` |
| REST base URL | `http://localhost:5000/api` |
| Authentication base URL | `http://localhost:5000/api/auth` |
| Socket.IO URL | `http://localhost:5000` |
| Default frontend CORS origin | `http://localhost:5173` |
| Default request format | JSON (`application/json`) |
| File-upload format | Multipart form data (`multipart/form-data`) |
| Database | MySQL |
| Timezone | Database pool and inserted timestamps use UTC |


## Database setup

Create the MySQL tables using `tableQueries.txt`, then configure these values in `secrets/secrets.env`:

| Setting | Meaning |
|---|---|
| `DB_HOST` | MySQL host |
| `DB_USER` | MySQL username |
| `DB_PASS` | MySQL password |
| `DB_NAME` | MySQL database name |
| `PASSWORD_KEY` | Server-side password pepper appended before bcrypt hashing |
| `MESSAGE_KEY` | AES-256-GCM key represented as 64 hexadecimal characters |
| `PORT` | Optional HTTP port; defaults to `5000` |

The JWT secrets currently come from `secrets/jwt.js` as `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET`. Replace the placeholder values with strong independent secrets before deployment. Do not commit production secrets.


### Main backend components

| Path | Responsibility |
|---|---|
| `src/server.js` | Express, CORS, Socket.IO, database initialization, and route mounting |
| `src/routes/authRoutes.js` | Registration, login, refresh-token rotation, and logout |
| `src/routes/client.js` | Chats, messages, uploads, downloads, message deletion/editing, and user updates |
| `src/routes/roles.js` | Roles and user-list endpoints |
| `src/middleware/auth.js` | HTTP bearer-token verification |
| `src/middleware/socketAuth.js` | Socket.IO token verification |
| `src/socket/socket.js` | Chat-room join/leave behavior |
| `src/helper.js` | JWT helpers, encryption, hashing, validation, and file validation |
| `src/db.js` | MySQL connection pool |

## Authentication

All endpoints marked **Access token required** expect this header:

```http
Authorization: Bearer <accessToken>
```

Access tokens expire after 15 minutes. Refresh tokens expire after 7 days and are stored in the database. A successful refresh rotates the refresh token: the old refresh token is deleted and must not be reused.


## Validation and data conventions

### Field rules

| Field | Current rule |
|---|---|
| `userName` | 3–30 Unicode letters, digits, or underscores |
| `phoneNumber` | Optional leading `+`, followed by exactly 11 or 12 digits |
| `chatId` | 16–64 lowercase hexadecimal characters or hyphens; generated values are UUIDs |
| Numeric IDs | One or more decimal digits |
| Message text | String with a maximum length of 5,000 characters; empty text is not accepted by send/edit routes |
| Timestamps | Returned as database timestamps; inserts explicitly use `UTC_TIMESTAMP()` |
| Boolean database values | Usually serialized by MySQL as `0` or `1` |

Text sent through `POST /api/send-message` has ASCII control characters removed before encryption and storage. Message text is encrypted at rest using AES-256-GCM and decrypted before it is returned by the API.

### File-upload rules

| Rule | Value |
|---|---|
| Multipart field name | `files` |
| Maximum number of files | 5 per request |
| Maximum size | 100 MiB per file |
| Allowed types | JPEG, PNG, PDF, plain text |
| Accepted detected MIME types | `image/jpeg`, `image/png`, `application/pdf`, `text/plain` |

The server checks file content, not only the extension. It forces the extension to `.jpg`, `.png`, `.pdf`, or `.txt` based on detected content. Unsupported files are removed from disk and omitted from `req.files`. If no valid text or file remains, the route responds with `400 Message or files required`.

The browser must generate the multipart boundary. Do not manually set a bare `Content-Type: multipart/form-data` header, and do not send a JavaScript `File` inside JSON because JSON serializes it as `{}`.


Correct browser example:

```js
const body = new FormData();
body.append("chatId", chatId);
body.append("message", "Optional text");
body.append("files", fileInput.files[0]);

await fetch("http://localhost:5000/api/send-message", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${accessToken}`,
  },
  body,
});
```

## API endpoint list

| Method | Path | Authentication | Request type | Purpose |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | None | JSON | Register a user |
| `POST` | `/api/auth/login` | None | JSON | Log in and obtain tokens |
| `POST` | `/api/auth/refresh` | Refresh token in JSON | JSON | Rotate tokens |
| `POST` | `/api/auth/logout` | None | JSON | Revoke a refresh token |
| `POST` | `/api/chats` | Access token | JSON | Create or find a direct chat |
| `GET` | `/api/chats` | Access token | None | List the authenticated user's chats |
| `POST` | `/api/send-message` | Access token | JSON or multipart | Send text and/or files |
| `GET` | `/api/messages/:chatId` | Access token | None | Get messages in a chat |
| `GET` | `/api/download-file` | Access token | Query parameters | Download an attachment |
| `PATCH` | `/api/messages/:id` | Access token | JSON | Edit an owned text message |
| `DELETE` | `/api/messages/:id` | Access token | Query parameters | Hide or permanently delete an owned message |
| `DELETE` | `/api/chat/:id` | Access token | None | Remove a chat for the current user |
| `PATCH` | `/api/user?id=:id` | Access token | JSON + query | Update the authenticated user |
| `POST` | `/api/role` | Access token | JSON | Create a role |
| `GET` | `/api/roles` | None | None | List roles |
| `GET` | `/api/roles/:id` | Access token | None | List users matching a role value |
| `DELETE` | `/api/role/:id` | Access token | None | Delete a role record |
| `GET` | `/api/users` | Access token | None | List users grouped by role |

## Authentication endpoints

### Register a user

`POST /api/auth/register`

Authentication: **Not required**

Content type: `application/json`

Request fields:

| Field | Type | Required | Explanation |
|---|---|---|---|
| `userName` | string | Yes | Must match the username rule |
| `password` | string | Yes | No minimum length is currently enforced |
| `phoneNumber` | string | Yes | Must match the phone-number rule |
| `role` | string | Effectively yes | Inserted directly into `users.role`; the route does not validate it |

Example request:

```json
{
  "userName": "alice_1",
  "password": "correct-horse-battery-staple",
  "phoneNumber": "+12125550123",
  "role": "user"
}
```

Success — `201 Created`:

```json
{
  "success": true,
  "message": "User created."
}
```

Possible responses:

| Status | Reason |
|---|---|
| `400` | A required field is missing, or username/phone validation fails |
| `409` | Username already exists (`Duplicated userName.`) |
| `500` | Database, hashing, duplicate phone number, or other registration failure |

### Log in

`POST /api/auth/login`

Authentication: **Not required**

Content type: `application/json`

Example request:

```json
{
  "userName": "alice_1",
  "password": "correct-horse-battery-staple"
}
```

Success — `200 OK`:

```json
{
  "success": true,
  "accessToken": "<JWT access token>",
  "refreshToken": "<JWT refresh token>"
}
```

Possible responses:

| Status | Reason |
|---|---|
| `400` | `userName` or `password` is missing |
| `401` | Username or password is incorrect; both cases return `Invalid username or password.` |
| `500` | Database, hashing, or token-storage failure |

### Refresh tokens

`POST /api/auth/refresh`

Authentication: **No access-token header required**

Content type: `application/json`

Example request:

```json
{
  "token": "<current refresh token>"
}
```

Success — `200 OK`:

```json
{
  "success": true,
  "accessToken": "<new access token>",
  "refreshToken": "<new refresh token>"
}
```

After success, replace both locally stored tokens. The old refresh token has been revoked.

Possible responses:

| Status | Response message |
|---|---|
| `401` | `No refresh token` |
| `403` | `Invalid or expired refresh token` |
| `403` | `Invalid refresh token payload` |
| `403` | `Refresh token revoked or expired` |
| `500` | `Refresh failed due to an unexpected error.` |

### Log out

`POST /api/auth/logout`

Authentication: **Not required**

Content type: `application/json`

Example request:

```json
{
  "token": "<refresh token>"
}
```

Success — `200 OK`:

```json
{
  "success": true,
  "message": "Logged out."
}
```

If `token` is omitted, logout is a successful no-op. If provided, the matching refresh-token database row is deleted. Clients should clear local access and refresh tokens even if the network request fails.

## Chat and message endpoints

### Create or find a direct chat

`POST /api/chats`

Authentication: **Access token required**

Content type: `application/json`

Example request:

```json
{
  "receiverUsername": "bob_2"
}
```

Success — `201 Created` for a new chat, or `200 OK` for an existing chat:

```json
{
  "success": true,
  "data": {
    "chatId": "a35bb849-fefa-479d-9af5-5173fedbb4f5"
  }
}
```

Possible responses:

| Status | Reason |
|---|---|
| `400` | Missing/invalid receiver username, or user tried to chat with themself |
| `404` | Receiver does not exist |
| `500` | Chat lookup or creation failed |

### List current user's chats

`GET /api/chats`

Authentication: **Access token required**

Request body: None

Success — `200 OK`:

```json
{
  "success": true,
  "data": [
    {
      "chatId": "a35bb849-fefa-479d-9af5-5173fedbb4f5",
      "userId": 8,
      "userName": "bob_2",
      "role": "user"
    }
  ]
}
```

`data` is an empty array when the user has no chats. The endpoint does not paginate or sort explicitly.

### Send a text message

`POST /api/send-message`

Authentication: **Access token required**

Content type: `application/json`

Example request:

```json
{
  "chatId": "a35bb849-fefa-479d-9af5-5173fedbb4f5",
  "message": "Hello"
}
```

### Send files, or text and files together

`POST /api/send-message`

Authentication: **Access token required**

Content type: `multipart/form-data` with a browser/client-generated boundary

Multipart fields:

| Field | Type | Required | Explanation |
|---|---|---|---|
| `chatId` | text | Yes | Chat UUID |
| `message` | text | No | Optional text message |
| `files` | file | At least one if message is absent | Repeat this same field for every attachment |

Correct cURL example:

```bash
curl -X POST "http://localhost:5000/api/send-message" \
  -H "Authorization: Bearer ACCESS_TOKEN" \
  -F "chatId=a35bb849-fefa-479d-9af5-5173fedbb4f5" \
  -F "message=Optional caption" \
  -F "files=@/absolute/path/photo.jpg" \
  -F "files=@/absolute/path/document.pdf"
```

Do not send this, because it contains no file bytes:

```json
{
  "chatId": "a35bb849-fefa-479d-9af5-5173fedbb4f5",
  "files": {}
}
```

Success — `200 OK`:

```json
{
  "success": true,
  "message": "message and files saved",
  "filesSaved": 2,
  "ids": [101, 102, 103]
}
```

The text and every file are stored as separate message rows. Therefore, when one text message and two files are sent, `ids` contains three IDs. `filesSaved` only counts accepted files.

Possible responses:

| Status | Reason |
|---|---|
| `400` | Missing/invalid `chatId` |
| `400` | Neither valid text nor valid files were received |
| `400` | Message is not a string or exceeds 5,000 characters |
| `500` | File validation, database insertion, or another send failure |

Multer limit errors occur before the route handler. Because the server has no custom Multer error handler, those responses may not use the normal JSON error shape.

After committing the message, the backend emits `new-message` to the Socket.IO room named by `chatId`.

### Get messages

`GET /api/messages/:chatId`

Authentication: **Access token required**

Path parameter:

| Parameter | Type | Explanation |
|---|---|---|
| `chatId` | string | Chat UUID |

Success — `200 OK`:

```json
{
  "success": true,
  "data": [
    {
      "id": 100,
      "time": "2026-08-07T14:30:00.000Z",
      "senderId": 7,
      "text": "Hello",
      "fileName": null,
      "fileUrl": null,
      "mimeType": null,
      "isDelete": 0,
      "isRead": 0
    },
    {
      "id": 101,
      "time": "2026-08-07T14:30:01.000Z",
      "senderId": 7,
      "text": null,
      "fileName": "photo.jpg",
      "fileUrl": "/download-file?userId=ENCRYPTED_USER_ID&file=userMessage_RANDOM_photo.jpg",
      "mimeType": "image/jpeg",
      "isDelete": 0,
      "isRead": 0
    }
  ]
}
```

Messages are ordered by `created_at ASC`. Text is decrypted before it is returned. For an attachment:

- `fileName` is the sanitized display filename without the random storage prefix.
- `fileUrl` contains the real stored filename and an encrypted identifier bound to the current authenticated user.
- `mimeType` is inferred from the filename extension.

If the query returns no message rows, the current backend responds with `400`, not an empty array:

```json
{
  "success": false,
  "messages": "chatId not found"
}
```

This response is also returned for a valid newly created chat that has no messages.

### Download a file

`GET /api/download-file?userId=:encryptedUserId&file=:storedFileName`

Authentication: **Access token required**

Use the complete `fileUrl` returned by `GET /api/messages/:chatId`. Do not replace its `file` value with the shorter display `fileName`.

Example:

```bash
curl -L \
  -H "Authorization: Bearer ACCESS_TOKEN" \
  "http://localhost:5000/api/download-file?userId=URL_ENCODED_VALUE&file=userMessage_RANDOM_photo.jpg" \
  --output photo.jpg
```

Success — `200 OK`:

- Body: binary file data.
- `Content-Disposition`: attachment response generated by Express.
- Content type: inferred by Express from the file.

Possible JSON error responses:

| Status | Reason |
|---|---|
| `400` | `file` is missing while `userId` is present |
| `403` | `userId` is missing, or decrypts to a different user |
| `404` | The stored filename does not exist on disk |
| `500` | Identifier decryption or file transfer failed |

### Edit a text message

`PATCH /api/messages/:id`

Authentication: **Access token required**

Content type: `application/json`

Only the authenticated sender can edit their own non-deleted text message. File-only messages cannot be edited.

Example request:

```json
{
  "text": "Updated text"
}
```

Success — `200 OK`:

```json
{
  "success": true,
  "message": "Message updated"
}
```

The new text is encrypted and the database `version` is incremented.

Possible responses:

| Status | Reason |
|---|---|
| `400` | Missing/invalid text or message ID; file-only message cannot be updated |
| `404` | No owned, non-deleted message was found |
| `403` | Update affected no rows |
| `500` | Update failed |

### Delete or hide a message

`DELETE /api/messages/:id?scope=:scope&senderId=:senderId`

Authentication: **Access token required**

Query parameters:

| Parameter | Allowed values | Explanation |
|---|---|---|
| `scope` | `one`, `both` | Controls soft versus permanent deletion |
| `senderId` | Numeric user ID | Must equal the user ID in the access token |

Example:

```http
DELETE /api/messages/101?scope=both&senderId=7
Authorization: Bearer <accessToken>
```

Scope behavior:

| Scope | Behavior |
|---|---|
| `one` | Sets `is_delete = TRUE`; the row remains and is still returned by the message-list query with `isDelete: 1` |
| `both` | Deletes the message row; if it has a file, the physical file is deleted first |

Success — `200 OK`:

```json
{
  "success": true,
  "message": "Messege deleted"
}
```

The misspelling in `Messege deleted` is the current literal API response.

Possible responses:

| Status | Reason |
|---|---|
| `400` | Invalid ID, `scope`, or `senderId` |
| `403` | Query `senderId` does not equal authenticated user ID |
| `404` | Owned message was not found |
| `500` | File deletion or database deletion failed |

### Delete a chat for the current user

`DELETE /api/chat/:id`

Authentication: **Access token required**

`id` is the chat UUID, not the numeric primary key.

Success — `200 OK`:

```json
{
  "success": true,
  "message": "Chat deleted"
}
```

The first participant who deletes a chat is removed from `chat_participants` by setting their participant column to `NULL`. If the other participant already removed the chat, the remaining deletion removes the parent chat row; foreign-key cascades then remove dependent chat data.

Possible responses:

| Status | Reason |
|---|---|
| `400` | Missing or invalid chat UUID |
| `403` | Authenticated user is not a participant |
| `404` | Chat does not exist |
| `500` | Delete failed |

## User and role endpoints

### Update the authenticated user

`PATCH /api/user?id=:id`

Authentication: **Access token required**

Content type: `application/json`

At least one of these fields is required:

| Field | Type | Validation |
|---|---|---|
| `userName` | string | Username rule |
| `password` | string | No minimum length currently enforced; value is bcrypt-hashed with the server pepper |
| `phoneNumber` | string | Phone-number rule |
| `role` | string | No role-existence or permission validation |

Example request:

```http
PATCH /api/user?id=7
Authorization: Bearer <accessToken>
Content-Type: application/json
```

```json
{
  "userName": "alice_updated",
  "phoneNumber": "+12125550124"
}
```

Success — `200 OK`:

```json
{
  "success": true,
  "message": "User updated"
}
```

The `id` query parameter is required and must be numeric, but the update query uses the authenticated token's user ID. It does not use the supplied `id` to choose the target user.

Possible responses:

| Status | Reason |
|---|---|
| `400` | No fields, invalid username/phone number, or invalid query ID |
| `404` | Authenticated user was not found |
| `500` | Duplicate data, hash failure, or database update failure |

### Create a role

`POST /api/role`

Authentication: **Access token required**

Content type: `application/json`

Example request:

```json
{
  "roleName": "moderator",
  "priority": 2
}
```

`priority` is optional and defaults to `1` when omitted or otherwise falsy.

Success — `200 OK`:

```json
{
  "success": true,
  "message": "New role added"
}
```

Possible responses are `400` for a missing `roleName` and `500` for duplicate roles or database failures. The route requires authentication but does not check whether the authenticated user is an administrator.

### List roles

`GET /api/roles`

Authentication: **Not required**

Success — `200 OK`:

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "user",
      "priority": 1
    },
    {
      "id": 2,
      "name": "moderator",
      "priority": 2
    }
  ]
}
```

Roles are ordered by creation time. An empty role table returns `data: []`. Database failures return `500 Failed to get roles`.

### List users by role value

`GET /api/roles/:id`

Authentication: **Access token required**

Despite the parameter name `id`, the route compares the raw path value directly with `users.role`. Pass the value stored in `users.role`, such as `user` or a numeric-looking role value used by your database.

Success — `200 OK`:

```json
{
  "success": true,
  "count": 2,
  "data": [
    {
      "userName": "alice_1"
    },
    {
      "userName": "bob_2"
    }
  ]
}
```

No matches return `count: 0` and `data: []`. Database failures return `500 Unexpected error`.

### Delete a role

`DELETE /api/role/:id`

Authentication: **Access token required**

The path `id` must be numeric.

Success — `200 OK`:

```json
{
  "success": true,
  "message": "Role deleted"
}
```

Possible responses:

| Status | Reason |
|---|---|
| `403` | Missing/invalid numeric ID (this route currently uses `403`, not `400`) |
| `404` | Role record not found |
| `500` | Delete failed |

Authentication is required, but administrator privileges are not checked.

### List users grouped by role

`GET /api/users`

Authentication: **Access token required**

Success — `200 OK`:

```json
{
  "success": true,
  "data": {
    "user": [
      "alice_1",
      "bob_2"
    ],
    "moderator": [
      "charlie_3"
    ]
  }
}
```

Object keys are the exact values stored in `users.role`. Database failures return `500 Unexpected error`.

## Socket.IO API

Connect to the server root, not `/api`, and provide the access token through the Socket.IO authentication object:

```js
import { io } from "socket.io-client";

const socket = io("http://localhost:5000", {
  auth: {
    token: accessToken,
  },
});
```

An absent or invalid token rejects the connection with `connect_error`. JWT expiry is verified. The current socket middleware does not explicitly verify the JWT `type` field, although clients should always send an access token.

### Join a chat room

Client event:

```js
socket.emit("join-chat", "a35bb849-fefa-479d-9af5-5173fedbb4f5");
```

The server queries `chat_participants` and only joins the socket when the authenticated user belongs to the chat. Joining an already joined room is ignored.

Failure events:

```js
socket.on("error", (message) => {
  // "Unauthorized chat access" or "Join chat failed"
});
```

### Leave a chat room

Client event:

```js
socket.emit("leave-chat", "a35bb849-fefa-479d-9af5-5173fedbb4f5");
```

The server leaves the room when the payload is a string. There is no acknowledgement payload.

### Receive new-message notifications

Server event:

```js
socket.on("new-message", (payload) => {
  console.log(payload);
});
```

Example payload:

```json
{
  "chatId": "a35bb849-fefa-479d-9af5-5173fedbb4f5",
  "senderId": 7,
  "message": "Hello",
  "files": []
}
```

The event is emitted after `POST /api/send-message` commits. For uploads, `files` contains server-side Multer metadata rather than the normalized message objects returned by `GET /api/messages/:chatId`. A client should treat this event as a notification and reload messages through the REST endpoint.

Socket.IO rooms are transport-local and are lost after reconnection. Clients should re-emit `join-chat` after every successful reconnect.
