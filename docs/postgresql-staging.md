# PostgreSQL para staging

Las migraciones de Drizzle están en `supabase/drizzle`. La línea base reproduce el esquema de la aplicación y la segunda migración instala funciones, triggers, índices adicionales y permisos. Los archivos de `supabase/migrations` conservan el historial anterior. Usá Drizzle para instalar o actualizar la base desde este commit.

## Base nueva

1. Prepará una base PostgreSQL o un proyecto Supabase vacío y separado para staging. Configurá `DIRECT_DATABASE_URL` en `.env.local` con la conexión directa o el pool de sesión. La cuenta migradora debe ser propietaria de las tablas de la aplicación y poder instalar el trigger en `auth.users` si usás Supabase. Configurá `DATABASE_URL` para el servidor de la aplicación con el rol privado que accede a las tablas con RLS.
2. Ejecutá `npm ci` y `npm run db:migrate`. En PostgreSQL independiente se instala el esquema de datos. Con Supabase, si existe `auth.users`, se instala además el trigger de sincronización y se limita la lectura de roles al usuario autenticado correspondiente.
3. Para cargar fixtures en una base de staging, ejecutá `PILATES_SEED_STAGING=1 npm run db:seed:staging`. En PostgreSQL independiente usa tres identidades con direcciones `@pilates-staging.invalid`. En Supabase creá primero tres identidades de prueba y configurá `PILATES_STAGING_ALUMNA_EMAIL`, `PILATES_STAGING_STAFF_EMAIL` y `PILATES_STAGING_ADMIN_EMAIL` con sus correos. El seed usa sus IDs de Auth y asigna los roles. Para probar OTP usá buzones de prueba accesibles.
4. La carga deja dos clases a las 18:00 de Buenos Aires, un pack, un extra y una orden aprobada ficticia con cuatro sesiones disponibles. Repetirla conserva los datos existentes y las fechas de las clases ya creadas.

## Copia de la base anterior

1. Restaurá un respaldo en una base aislada. Configurá `DIRECT_DATABASE_URL` para esa copia y detén las escrituras durante la incorporación del historial.
2. Ejecutá `PILATES_ADOPT_BASELINE=1 npm run db:adopt`. El comando compara columnas, tipos, restricciones e índices de la línea base contra el catálogo de la copia. Si hay una diferencia, muestra las claves que difieren y revierte la adopción.
3. Ejecutá `npm run db:migrate`. Se aplican las migraciones restantes. Comprobá órdenes, créditos, consentimientos y el acceso por rol antes de promover el resultado.

Para cambios de esquema posteriores, editá `src/db/schema.ts` y ejecutá `npm run db:generate`. Conservá el historial y sus archivos de metadatos en Git.

## Acceso de prueba sin correo real

En Preview o en desarrollo local, configurá `PILATES_STAGING_AUTH_MODE=mock`, un secreto
hexadecimal aleatorio de al menos 40 caracteres en `PILATES_STAGING_AUTH_SECRET` y aplicá
el seed con ese mismo modo. Las cuentas son `alumna@pilates-staging.invalid`,
`staff@pilates-staging.invalid` y `admin@pilates-staging.invalid`. En `/ingresar` pedí el
código para la cuenta deseada y pegá los primeros 24 caracteres hexadecimales de
`HMAC-SHA-256(PILATES_STAGING_AUTH_SECRET, "login:" + correo)`. Compartí solo el código
del rol correspondiente por un canal privado. El secreto queda en el servidor.
Las integraciones de salida usan mock y el cron manual usa `CRON_SECRET`.
