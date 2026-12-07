from fastapi import Depends, FastAPI

from app.auth import Role, User, current_user, require_role


def sign_in(app, email="ana@uni.org", role=Role.INTERESTED):
    """Substitutes the authenticated user. Only tests can do this: the application has no such switch."""
    app.dependency_overrides[current_user] = lambda: User(email=email, role=role)


def whoami_app() -> FastAPI:
    """A tiny application whose only route returns the authenticated user: it tests the
    authentication on its own, without depending on any endpoint of the portal."""
    app = FastAPI()

    @app.get("/whoami")
    def whoami(user: User = Depends(require_role(Role.INTERESTED))):
        return {"email": user.email, "role": user.role.name.lower()}

    return app
