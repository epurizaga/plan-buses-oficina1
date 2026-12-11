# Plan de buses · Oficina 1

Dashboard interactivo para planificar **2 rutas de bus con paraderos fijos** (ida y vuelta) para el personal de la Oficina 1,
conectado a una **base de datos relacional en Supabase (PostgreSQL)** y desplegado como sitio estático en **Render**.

> Todos los datos están **anonimizados**: personas como `Empleado N` / `Trainee N`; la empresa figura como `Oficina 1`.
> El repositorio **no contiene datos de personas**, solo el esquema (`supabase/schema.sql`).

## Qué hace
- **Dashboard**: mapa con rutas, paraderos, horarios, filtros y exportación a CSV (calculado en el navegador con los datos de la BD).
- **Personas**: agregar, modificar y eliminar (solo administradores), con validaciones.
- **Catálogos**: áreas, distritos, modos de transporte y oficinas (no se pueden borrar si están en uso).
- **Modelo de datos**: diagrama entidad-relación con conteo de filas en vivo.
- **Usuarios / Auditoría**: aprobación de cuentas y bitácora de cambios (solo administradores).

## Modelo relacional
`personas` (N) → `tipos_personal`, `oficinas`, `areas`, `distritos`, `modos_transporte` (1) mediante llaves foráneas con `ON DELETE RESTRICT`.
Además: `perfiles` (rol por usuario), `auditoria` (triggers). Ver `supabase/schema.sql`.

## Seguridad
- Supabase Auth (correo + contraseña). El **primer usuario registrado es administrador**; los demás quedan `pendiente` hasta ser aprobados.
- Row Level Security en todas las tablas: `admin` lee y escribe, `lector` solo lee, `pendiente` no ve nada.
- La clave incluida en `public/config.js` es la clave **pública (anon)**; sin sesión aprobada no da acceso a datos.
- Siempre debe existir al menos un administrador (trigger).

## Despliegue
Sitio estático en Render (`render.yaml`, carpeta `public/`). Tras desplegar, en Supabase → Authentication → URL Configuration,
poner la URL de Render como **Site URL**.
