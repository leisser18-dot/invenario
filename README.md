# Invenario (Fibex)

Sistema de inventario web para Fibex. Frontend estático servido por un Cloudflare Worker, con datos de inventario en Google Sheets (Apps Script) y módulos adicionales (usuarios, opciones, correos, TuriCopy) persistidos en Cloudflare KV.

## Estructura del proyecto

```
.
├── frontend/                 # Frontend (HTML/CSS/JS estático)
│   ├── index.html            # App principal (SPA)
│   ├── usuarios.js           # Seed/lista local de usuarios
│   ├── logo.png
│   ├── turicopy.png
│   ├── plantilla_acta.docx
│   └── ...
├── backend/                  # Backend (Cloudflare Worker)
│   └── worker.js             # API (/api/*) + sirve assets
├── scripts/                  # Scripts y herramientas
│   ├── dev-server.mjs        # Servidor local de desarrollo (proxy /api -> worker desplegado)
│   └── apps-script/
│       └── Code.gs           # Google Apps Script (lectura/escritura en Google Sheets)
├── dotnet/                   # Proyectos .NET / C# (si aplica)
├── wrangler.jsonc            # Configuración de Cloudflare Wrangler
├── package.json
└── .gitignore
```

## Requisitos

- Node.js (LTS) para el servidor local de desarrollo.
- (Opcional) Wrangler (`npm install`) para desplegar / `wrangler dev`. Nota: en algunas máquinas Windows `workerd` puede fallar al iniciar; en ese caso usar el servidor local incluido.

## Desarrollo local

1. Instalar dependencias (solo la primera vez):
   ```powershell
   npm install
   ```

2. Levantar el servidor local:
   ```powershell
   npm run dev
   ```
   Abre `http://localhost:8787/`.

El servidor `scripts/dev-server.mjs` sirve `frontend/` y hace proxy de las rutas `/api/*` al worker desplegado (ver `WORKER_ORIGIN` dentro del script / variable de entorno). Esto permite trabajar la UI en local usando la API real.

## Despliegue

- Desplegar el Worker (Cloudflare): `npx wrangler deploy` (requiere autenticación de Cloudflare y el KV configurado en `wrangler.jsonc`).
- El frontend se sirve como assets del Worker (carpeta `frontend/`).
- El Apps Script (`scripts/apps-script/Code.gs`) se despliega por separado en Google Apps Script vinculado a la hoja de cálculo.

## Notas

- Los datos del inventario general se cargan desde Google Apps Script (`SCRIPT_URL` en `frontend/index.html`).
- Los módulos Usuarios/Opciones/Correos/TuriCopy usan la API del Worker (`/api/*`) respaldada por KV.
- No commitear secretos. Las credenciales/tokens deben manejarse fuera del repo.