# SocialFlow Content Calendar — Setup & Client Deployment Guide

## 1. Environment Variables
Configure the following environment variables in `.env` or your hosting platform's Secrets panel:

```env
APP_URL=https://your-production-domain.com
META_APP_ID=your_meta_app_id
META_APP_SECRET=your_meta_app_secret
META_GRAPH_VERSION=v21.0
SESSION_SECRET=random_64_char_secret_string
```

> **Important:** `APP_URL` must be a publicly reachable `https://` URL when publishing to **Instagram**, because the Instagram Graph API downloads images from `${APP_URL}/uploads/...`.

---

## 2. Meta Developer App Setup (Facebook & Instagram OAuth)
1. Go to [Meta for Developers](https://developers.facebook.com/apps/) and create a **Business** app.
2. Add the **Facebook Login for Business** product and enable **Instagram Graph API** permissions:
   - `pages_show_list`
   - `pages_read_engagement`
   - `pages_manage_posts`
   - `instagram_basic`
   - `instagram_content_publish`
3. Under **Facebook Login → Settings → Valid OAuth Redirect URIs**, add your exact callback URL:
   - `https://<YOUR_APP_URL>/auth/meta/callback`
4. Make sure each **Instagram account is a Professional (Business or Creator) account** and is **linked to its corresponding Facebook Page** (Facebook Page Settings → Linked Accounts → Instagram).
5. In the app's **Connected Accounts** tab, add 2–3+ account workspaces, click **Connect Account**, authorize your Facebook Pages / Instagram accounts, and toggle each account between **Sandbox** and **Live Meta Graph API**.

---

## 3. Uploading Posts via Excel (`.xlsx` / `.csv`)
- Click **Import Excel** in the top bar (or download the sample `.xlsx` template directly from the modal).
- Select the **Target Social Account** so each connected Instagram/Facebook account gets its own separate Excel sheet and calendar.
- Supported poster image sources inside your Excel sheet:
  1. **Embedded images pasted directly inside `.xlsx` rows** (automatically extracted to `/uploads/`).
  2. **`=IMAGE("https://...")` formula cells** or direct `https://` image URLs.
  3. **Google Drive or Dropbox share links** (automatically converted to direct image URLs).
  4. **Poster filenames** (e.g., `day1.jpg`) paired via **Bulk Attach Poster Images**, or click any row thumbnail in the preview table to attach an image directly.
- Up to **30 posts** can be scheduled **per account**. Once imported, approve individual posts or click **Approve All**—the Node.js backend scheduler checks every 10 seconds and automatically publishes approved posts to each account when due.

---

## 4. Running Locally & In Production
```bash
# Install dependencies
npm install

# Start development server (Express API + Vite on port 3000)
npm run dev

# Build frontend for production
npm run build

# Start production server
NODE_ENV=production npm start
```
