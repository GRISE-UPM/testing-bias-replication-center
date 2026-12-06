from app.auth import Role, User, current_user


def sign_in(app, email="ana@uni.org", role=Role.INTERESTED):
    """Substitutes the authenticated user. Only tests can do this: the application has no such switch."""
    app.dependency_overrides[current_user] = lambda: User(email=email, role=role)
