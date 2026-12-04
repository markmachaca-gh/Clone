update public.profiles p
set role = 'admin', updated_at = now()
from auth.users u
where u.id = p.id
  and u.email_confirmed_at is not null
  and p.email = lower('CAMBIA_ESTE_CORREO@ejemplo.com')
returning p.email, p.role;
