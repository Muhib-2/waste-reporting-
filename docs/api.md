# Waste Reporting API

This is the reference for the REST API in `backend/src`. Field names and response shapes are taken from the code.

- **Base URL (local):** `http://localhost:5000/api`
- **Format:** JSON for requests and responses. The one exception is `POST /api/reports`, which takes `multipart/form-data`.
- **CORS:** only the origin in `FRONTEND_URL` is allowed. The default is `http://localhost:5173`.
- **Timestamps** are ISO 8601 strings in UTC, for example `"2026-12-17T08:15:30.123Z"`.

## Authentication

1. Call `POST /api/auth/login` and keep the `token` from the response.
2. Send it on protected requests:

   ```
   Authorization: Bearer <token>
   ```

3. Tokens expire after **1 day**. After that, protected endpoints return `401` and the user has to log in again.

The token payload holds the user's `id` and `role` (`"resident"` or `"admin"`). Use the `user` object from the login response, or `GET /api/auth/me`, to show who is logged in.

### Access levels

| Level | Meaning |
| --- | --- |
| Anyone | No token needed |
| Logged in | Valid token required |
| Admin | Valid token, and the user's role is `admin` |

## Errors

Every error is a JSON object with one field:

```json
{ "error": "Human-readable message" }
```

| Code | When |
| --- | --- |
| 400 | Bad input. The message says which field. |
| 401 | Not logged in, or the token is missing, invalid or expired |
| 403 | Logged in but not an admin |
| 404 | The resource does not exist |
| 500 | Unexpected server error: `{ "error": "Server error" }` |

These auth errors apply to every protected endpoint, so the tables below don't repeat them:

| Code | Message |
| --- | --- |
| 401 | `Not logged in`: there's no `Authorization` header, or it isn't in `Bearer <token>` form |
| 401 | `Invalid or expired token` |
| 403 | `Admins only`: admin endpoints only |

Two things to watch for:
- An unknown path, such as `/api/nope`, returns Express's default **HTML** 404 page, not JSON.
- Malformed JSON in a request body currently returns `500 Server error`, not 400.

---

## Health

### `GET /api/health`

**Who:** Anyone
**Headers:** none

**200**

```json
{ "status": "ok" }
```

---

## Auth

### `POST /api/auth/register`

Creates a resident account. It does **not** log the user in, so call login afterwards.

**Who:** Anyone
**Headers:** `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `name` | string | Required. Trimmed, 1 to 100 characters. |
| `email` | string | Required. Must be a valid email, at most 150 characters. Stored in lowercase. |
| `password` | string | Required. At least 8 characters. |

```json
{ "name": "Aisyah Rahman", "email": "aisyah@example.com", "password": "secret123" }
```

**201**

```json
{ "id": 7, "name": "Aisyah Rahman", "email": "aisyah@example.com", "role": "resident" }
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Name is required (max 100 characters)` |
| 400 | `A valid email is required` |
| 400 | `Password must be at least 8 characters` |
| 400 | `Email is already registered` |

### `POST /api/auth/login`

**Who:** Anyone
**Headers:** `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `email` | string | Required. Case does not matter. |
| `password` | string | Required |

**200**

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": { "id": 7, "name": "Aisyah Rahman", "email": "aisyah@example.com", "role": "resident" }
}
```

**Errors**

| Code | Message |
| --- | --- |
| 401 | `Wrong email or password`. The same message is returned for an unknown email, a wrong password or a missing field. |

### `GET /api/auth/me`

Returns the logged-in user.

**Who:** Logged in
**Headers:** `Authorization: Bearer <token>`

**200**

```json
{
  "id": 7,
  "name": "Aisyah Rahman",
  "email": "aisyah@example.com",
  "role": "resident",
  "created_at": "2026-12-17T08:15:30.123Z"
}
```

**Errors**

| Code | Message |
| --- | --- |
| 401 | See [Errors](#errors) |
| 404 | `User not found`: the token is valid, but the account has been deleted |

---

## Categories

### `GET /api/categories`

Lists the categories for the report form, ordered by `id`.

**Who:** Anyone
**Headers:** none

**200**

```json
[
  { "id": 1, "name": "Illegal dumping" },
  { "id": 2, "name": "Overflowing bin" },
  { "id": 3, "name": "Missed collection" },
  { "id": 4, "name": "Hazardous waste" },
  { "id": 5, "name": "River or drain litter" },
  { "id": 6, "name": "Other" }
]
```

---

## Reports

### Report object

The list, detail and create endpoints all return reports in this shape:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | number | |
| `user_id` | number | The reporter's user id. Compare it with the logged-in user's `id` to spot "my" reports. |
| `category_id` | number | |
| `category_name` | string | |
| `reporter_name` | string | The reporter's email is never returned. |
| `title` | string | |
| `description` | string or null | |
| `latitude` | number | |
| `longitude` | number | |
| `address_text` | string or null | |
| `photo_url` | string or null | A public URL that works directly in `<img src>` |
| `status` | string | One of `submitted`, `verified`, `in_progress`, `resolved`, `rejected` |
| `created_at` | string | |
| `updated_at` | string | Changes when an admin changes the status |

**Status flow:** `submitted` → `verified` → `in_progress` → `resolved`. An admin can also set `rejected`. The API does not enforce this order, so an admin can set any status.

### `POST /api/reports`

Creates a report, optionally with one photo.

**Who:** Logged in
**Headers:** `Authorization: Bearer <token>`. Do **not** set `Content-Type` yourself, because the browser adds the multipart boundary. Send a `FormData`.

**Form fields**

| Field | Type | Rules |
| --- | --- | --- |
| `category_id` | number | Required. Must be an existing category id. |
| `title` | string | Required. Trimmed, 3 to 120 characters. |
| `latitude` | number | Required. Between -90 and 90. |
| `longitude` | number | Required. Between -180 and 180. |
| `description` | string | Optional. At most 2000 characters. |
| `address_text` | string | Optional. At most 200 characters. |
| `photo` | file | Optional. JPG or PNG only, at most 5 MB, one file. |

```js
const form = new FormData();
form.append('category_id', 1);
form.append('title', 'Rubbish dumped behind the market');
form.append('description', 'Several bags, smells bad');
form.append('latitude', 6.1248);
form.append('longitude', 100.3678);
form.append('address_text', 'Jalan Pasar, Alor Setar');
form.append('photo', fileInput.files[0]); // optional

await fetch(`${API}/reports`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}` },
  body: form,
});
```

**201:** the new [report object](#report-object)

```json
{
  "id": 12,
  "user_id": 7,
  "category_id": 1,
  "category_name": "Illegal dumping",
  "reporter_name": "Aisyah Rahman",
  "title": "Rubbish dumped behind the market",
  "description": "Several bags, smells bad",
  "latitude": 6.1248,
  "longitude": 100.3678,
  "address_text": "Jalan Pasar, Alor Setar",
  "photo_url": "https://vtzldpkltsrcbctcvsvb.supabase.co/storage/v1/object/public/report-photos/7/1734423330123-3f2b....png",
  "status": "submitted",
  "created_at": "2026-12-17T08:15:30.123Z",
  "updated_at": "2026-12-17T08:15:30.123Z"
}
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `category_id is required` (missing, or not a positive whole number) |
| 400 | `Category does not exist` |
| 400 | `Title must be 3 to 120 characters` |
| 400 | `Latitude must be between -90 and 90` |
| 400 | `Longitude must be between -180 and 180` |
| 400 | `Description must be at most 2000 characters` |
| 400 | `Address must be at most 200 characters` |
| 400 | `Photo must be a JPG or PNG image` |
| 400 | `Photo must be 5 MB or smaller` |
| 400 | `Upload error: <detail>`, for example when more than one file is sent or the field name is not `photo` |
| 401 | See [Errors](#errors) |
| 500 | `Server error`, which includes a failed photo upload to storage |

### `GET /api/reports`

Lists reports, newest first.

**Who:** Anyone. A token is only needed for `mine=true`.
**Headers:** `Authorization: Bearer <token>`, optional. An invalid token here is ignored, not rejected.

**Query parameters (all optional; they can be combined)**

| Param | Example | Meaning |
| --- | --- | --- |
| `status` | `?status=verified` | Only reports with this status |
| `category` | `?category=2` | Only reports with this category id |
| `mine` | `?mine=true` | Only the logged-in user's reports |

**200:** an array of [report objects](#report-object), which may be empty

```json
[
  {
    "id": 12,
    "user_id": 7,
    "category_id": 1,
    "category_name": "Illegal dumping",
    "reporter_name": "Aisyah Rahman",
    "title": "Rubbish dumped behind the market",
    "description": "Several bags, smells bad",
    "latitude": 6.1248,
    "longitude": 100.3678,
    "address_text": "Jalan Pasar, Alor Setar",
    "photo_url": null,
    "status": "verified",
    "created_at": "2026-12-17T08:15:30.123Z",
    "updated_at": "2026-12-17T09:02:11.456Z"
  }
]
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Invalid status filter` |
| 400 | `Invalid category filter` |
| 401 | `Log in to see your reports`: `mine=true` was sent without a valid token |

### `GET /api/reports/:id`

One report with its status history, oldest change first.

**Who:** Anyone
**Headers:** none

**200:** a [report object](#report-object) plus `history`

```json
{
  "id": 12,
  "user_id": 7,
  "category_id": 1,
  "category_name": "Illegal dumping",
  "reporter_name": "Aisyah Rahman",
  "title": "Rubbish dumped behind the market",
  "description": "Several bags, smells bad",
  "latitude": 6.1248,
  "longitude": 100.3678,
  "address_text": "Jalan Pasar, Alor Setar",
  "photo_url": null,
  "status": "verified",
  "created_at": "2026-12-17T08:15:30.123Z",
  "updated_at": "2026-12-17T09:02:11.456Z",
  "history": [
    {
      "id": 3,
      "old_status": "submitted",
      "new_status": "verified",
      "note": "Checked on site",
      "created_at": "2026-12-17T09:02:11.456Z",
      "admin_name": "Council Admin"
    }
  ]
}
```

`history` is an empty array until an admin changes the status. `note` can be `null`.

**Errors**

| Code | Message |
| --- | --- |
| 404 | `Report not found`, also returned when `:id` isn't a positive whole number |

### `PATCH /api/reports/:id/status`

Changes a report's status and records the change in its history. Both happen in one transaction.

**Who:** Admin
**Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`

**Body**

| Field | Type | Rules |
| --- | --- | --- |
| `status` | string | Required. One of `submitted`, `verified`, `in_progress`, `resolved`, `rejected`. |
| `note` | string | Optional. At most 1000 characters. |

```json
{ "status": "verified", "note": "Checked on site" }
```

**200**

```json
{ "id": 12, "old_status": "submitted", "status": "verified" }
```

**Errors**

| Code | Message |
| --- | --- |
| 400 | `Status must be one of: submitted, verified, in_progress, resolved, rejected` |
| 400 | `Note must be text, at most 1000 characters` |
| 401 / 403 | See [Errors](#errors) |
| 404 | `Report not found` |

### `DELETE /api/reports/:id`

Deletes a report, its status history, and its photo in storage if it has one.

**Who:** Admin
**Headers:** `Authorization: Bearer <token>`

**200**

```json
{ "deleted": 12, "photo_deleted": true }
```

`photo_deleted` is `false` when the report had no photo, or when removing the photo from storage failed. The report is deleted either way.

**Errors**

| Code | Message |
| --- | --- |
| 401 / 403 | See [Errors](#errors) |
| 404 | `Report not found` |

---

## Stats

### `GET /api/stats`

Counts for the admin dashboard.

**Who:** Admin
**Headers:** `Authorization: Bearer <token>`

**200**

```json
{
  "by_status": [
    { "status": "resolved", "count": 4 },
    { "status": "submitted", "count": 9 },
    { "status": "verified", "count": 3 }
  ],
  "by_category": [
    { "category": "Illegal dumping", "count": 6 },
    { "category": "Overflowing bin", "count": 5 },
    { "category": "Missed collection", "count": 2 },
    { "category": "Hazardous waste", "count": 0 },
    { "category": "River or drain litter", "count": 3 },
    { "category": "Other", "count": 0 }
  ],
  "per_day": [
    { "day": "2026-12-15", "count": 2 },
    { "day": "2026-12-17", "count": 5 }
  ]
}
```

How each list behaves:
- `by_status` only includes statuses that have at least one report, ordered alphabetically. Treat a missing status as 0.
- `by_category` always includes all categories, including those with 0 reports, ordered by category id.
- `per_day` covers the last 30 days. It only includes days with at least one report, oldest first. `day` is `YYYY-MM-DD` in the database's time zone (UTC on Supabase), so fill in the gaps on the frontend if you draw a continuous chart.

**Errors**

| Code | Message |
| --- | --- |
| 401 / 403 | See [Errors](#errors) |

---

## Endpoint summary

| Method and path | Who |
| --- | --- |
| `GET /api/health` | Anyone |
| `POST /api/auth/register` | Anyone |
| `POST /api/auth/login` | Anyone |
| `GET /api/auth/me` | Logged in |
| `GET /api/categories` | Anyone |
| `POST /api/reports` | Logged in |
| `GET /api/reports` | Anyone (`mine=true` needs a login) |
| `GET /api/reports/:id` | Anyone |
| `PATCH /api/reports/:id/status` | Admin |
| `DELETE /api/reports/:id` | Admin |
| `GET /api/stats` | Admin |
