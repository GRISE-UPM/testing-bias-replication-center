# Scripts de AWS (Learner Lab)

Requisitos: AWS CLI configurado (`aws sts get-caller-identity` responde) y Git Bash en Windows.
Las credenciales del Learner Lab duran 4 h; nunca se guardan en el repositorio.

    ./aws-scripts/cognito.sh create   # User Pool + App Client + dominio Hosted UI
    ./aws-scripts/cognito.sh show     # muestra IDs (no son secretos)
    ./aws-scripts/cognito.sh delete   # borra todo

El App Client es publico (sin secret), flujo `code` con PKCE, scopes `openid email profile`
y URL de retorno `http://localhost:4200` (unica HTTP que Cognito admite).
Los IDs generados quedan en `aws-scripts/cognito.generated.env` (ignorado por git).

## Usar Cognito en el portal (desarrollo local)

1. `./aws-scripts/cognito.sh create` (ya crea los grupos `organizer` y `participant`; si el
   pool ya existía, `./aws-scripts/cognito.sh groups`).
2. Backend (el archivo `cognito.generated.env` se lee solo, no hay que copiar IDs):

       cd backend
       pip install -r requirements.txt
       export AUTH_MODE=cognito          # en CMD de Windows: set AUTH_MODE=cognito
       uvicorn app.main:app --reload

3. Frontend: `cd frontend && npm install && npm start` y abrir http://localhost:4200
4. «Log in» → «Sign in» abre la pantalla de Cognito. La primera vez, «Sign up» con tu correo
   (llega un codigo de verificacion).
5. Para ser organizador: `./aws-scripts/cognito.sh organizer tu@correo.com`, cerrar sesion y volver a entrar.

Roles: grupo `organizer` → organizador; grupo `participant` → participante;
cualquier otro usuario autenticado → investigador interesado.

Cuando un organizador aprueba una solicitud de participacion (#4), el backend anade al usuario al grupo
`participant` con `cognito-idp:AdminAddUserToGroup`. Para eso necesita credenciales de AWS con permiso sobre el
User Pool (en el Learner Lab, las del propio laboratorio, exportadas en el entorno donde corre el backend).
Sin ellas la aprobacion falla con un error 502 y la solicitud sigue pendiente. El investigador ve el nuevo rol
cuando el portal renueva su sesion (al recargar la pagina).
Perfil de los investigadores (#42): nombre, apellido, cargo y universidad son atributos del usuario en
Cognito (`given_name`, `family_name`, `custom:position` y `custom:university`); el portal no guarda copia. El
backend los lee y los cambia con `AdminGetUser`, `AdminUpdateUserAttributes` y `AdminDeleteUserAttributes`, con las
mismas credenciales que usa para los grupos. `create` ya crea los atributos y deja que el App Client los lea; en un
User Pool que ya existe, ejecuta `./aws-scripts/cognito.sh profile` una vez. Los atributos personalizados no se pueden
quitar ni renombrar despues. El nuevo nombre aparece en el area de cuenta cuando el portal renueva la sesion (el portal
la renueva al guardar el perfil).
Si el Learner Lab se reinicia y cambia de cuenta, hay que ejecutar `delete` (si aplica) y `create` de nuevo.
