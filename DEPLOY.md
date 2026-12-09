# CivSim Free Online Hosting Guide (Wasmer Edge + Render + Neon)

This hybrid stack hosts the entire CivSim platform online for **$0/month**:
- **Frontends (`apps/web` + `apps/admin`)** → **Wasmer Edge** (static CDN)
- **Backend API & Socket.IO (`apps/api`)** → **Render.com** (Free Node Web Service)
- **PostgreSQL Database (`packages/db`)** → **Neon.tech** (Free Serverless Postgres)

---

## Step 1: Create Free PostgreSQL Database on Neon
1. Sign up at [neon.tech](https://neon.tech) and create a new project (`civsim`).
2. Copy the **Connection String** (`postgresql://...?sslmode=require`).

---

## Step 2: Deploy Backend API on Render.com (Free)
1. Push `civsim-platform` to a GitHub repository.
2. In [render.com](https://render.com), click **New → Blueprint** and select your repo (`render.yaml` is detected automatically).
3. When prompted for environment variables:
   - `DATABASE_URL`: paste your Neon connection string.
   - `CORS_ORIGINS`: set temporarily to `http://localhost:3000` (we'll update it with your `*.wasmer.app` URLs right after Step 4).
4. Wait for the build to complete and copy your live API URL, e.g.:
   `https://civsim-api.onrender.com`
5. Verify `https://civsim-api.onrender.com/health` returns `{"status":"ok"}`.

---

## Step 3: Install Wasmer CLI & Build Static Exports
Install Wasmer on Windows PowerShell:
```powershell
irm https://win.wasmer.io | iex
```
Restart your terminal and log in:
```powershell
wasmer login
```

Set your live Render API URL and build the static exports:
```powershell
cd "c:\Users\Eshan\Desktop\google pro\civsim-platform"
$env:NEXT_PUBLIC_API_URL = "https://civsim-api.onrender.com"
npm run build:wasmer
```
This outputs static sites into `apps/web/out` and `apps/admin/out`.

---

## Step 4: Deploy Both Frontends to Wasmer Edge
1. Replace `YOUR_WASMER_USERNAME` with your Wasmer username in:
   - `apps/web/wasmer.toml` and `apps/web/app.yaml`
   - `apps/admin/wasmer.toml` and `apps/admin/app.yaml`
2. Deploy Player Web App:
   ```powershell
   cd "c:\Users\Eshan\Desktop\google pro\civsim-platform\apps\web"
   wasmer deploy
   ```
3. Deploy Admin Portal:
   ```powershell
   cd "c:\Users\Eshan\Desktop\google pro\civsim-platform\apps\admin"
   wasmer deploy
   ```
4. Copy both live URLs (e.g. `https://civsim-web.wasmer.app` and `https://civsim-admin.wasmer.app`) and set `CORS_ORIGINS` in Render to:
   `https://civsim-web.wasmer.app,https://civsim-admin.wasmer.app`

---

## Seeded Accounts (Password: `CivSim!2026`)
- **Player**: `alice@civsim.io`
- **Superadmin**: `superadmin@civsim.io`
