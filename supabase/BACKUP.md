# Copia de seguridad nocturna (Supabase → Google Drive)

El workflow `.github/workflows/backup-notturno.yml` vuelca cada noche (02:30 UTC) la base de
datos, la cifra con AES-256 (gpg) y la sube a una carpeta privada de Google Drive. Conserva los
últimos 90 días (variable `BACKUP_GIORNI_CONSERVAZIONE`).

**Está apagado** hasta que se define la variable `BACKUP_DRIVE_ATTIVO = true`.

## Qué incluye

- `public.dump`: esquema y datos de la app (clientes, documentos, cobros, campañas, gastos…).
- `auth.dump`: solo datos de las cuentas de acceso (`auth.users`, `auth.identities`, `auth.mfa_factors`).

No incluye los archivos de Storage (fotos, tickets, PDF de reclamaciones) ni los secretos del
Vault (`cron_secret`, `app_url`), que se vuelven a crear a mano.

## Configurar (una vez)

En GitHub → Settings → Secrets and variables → Actions:

**Secrets**
- `SUPABASE_DB_URL`: cadena de conexión del **Session pooler** (Supabase → Connect → Session
  pooler, puerto 5432), con la contraseña de la base de datos. La conexión directa
  (`db.<ref>.supabase.co`) es solo IPv6 y los runners de GitHub no llegan.
- `BACKUP_PASSPHRASE`: frase de cifrado, mínimo 32 caracteres. Genérala con
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` y **guárdala en
  un gestor de contraseñas fuera de GitHub y de Drive**: sin ella las copias no se pueden abrir.
- `RCLONE_CONF`: contenido de un `rclone.conf` con un remoto llamado `drive` de tipo Google Drive.
  Se crea en un ordenador con `rclone config` (tipo `drive`, ámbito `drive.file` o `drive`), con la
  cuenta de Google dueña de la carpeta; luego se copia el contenido de `rclone config file`.

**Variables**
- `BACKUP_DRIVE_CARTELLA_ID`: id de la carpeta de Drive (la parte final de su URL, tras `/folders/`).
- `BACKUP_DRIVE_ATTIVO`: `true` para encenderlo.
- `BACKUP_GIORNI_CONSERVAZIONE` (opcional): días que se conservan, por defecto 90.

Para probarlo sin esperar a la noche: Actions → Backup nocturno → Run workflow.

## Restaurar

```bash
gpg --decrypt creativa-AAAA-MM-DD.tar.gz.gpg > copia.tar.gz   # pide la frase
mkdir copia && tar -xzf copia.tar.gz -C copia
# En un proyecto de Supabase nuevo (las tablas de auth ya existen):
pg_restore --data-only --disable-triggers -d "$DB_URL" copia/auth.dump
pg_restore --no-owner --no-privileges -d "$DB_URL" copia/public.dump
```

Después: volver a crear los secretos del Vault, los buckets de Storage y las variables de Vercel.
