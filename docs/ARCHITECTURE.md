# Architecture: SIPOTDA

```mermaid
flowchart LR
  U[Officer / Management] -->|browser| FE[Static frontend<br/>HTML + JS modules<br/>Leaflet · Chart · SheetJS]
  FE -->|REST + RPC, JWT| API[Supabase API<br/>PostgREST + Auth]
  API --> DB[(PostgreSQL<br/>vehicles · payments<br/>sale reports · users)]
  DB -->|RLS per role| API
  X[Excel: vehicle data / OSS] -->|validated import| FE
  FE -. demo mode .-> D[data/*.js<br/>synthetic data]
```

- **Frontend** shows the map, dashboards and forms. It contains no access-control logic.
- **Supabase API** receives JWT-authenticated requests; RPC functions such as `daftar_kendaraan` and `dashboard_kendaraan_bundel` calculate tax status on the server.
- **Database** stores vehicle master data, payments and sale reports; Row Level Security limits reads and writes per role.
- **Demo mode**: with no server configured, the app uses `frontend/data/*.js` (synthetic data).

## Folder structure
```
frontend/          # display layer (HTML + CSS + JavaScript modules), static hosting
  index.html
  css/             # styles and themes
  js/              # app modules, loaded in numbered order (00-config first)
  vendor/          # bundled third-party libraries (if any)
  data/            # SYNTHETIC demo data for serverless mode
backend/           # database schema / server-side service
docs/              # documentation and screenshots
```
