import argparse
from getpass import getpass

from pydantic import ValidationError
from sqlalchemy import func, select

from app.database import Base, SessionLocal, engine
from app.migrations import upgrade_legacy_columns
from app.models import User
from app.schemas import EmployeeInput
from app.security import hash_password


def main() -> None:
    parser = argparse.ArgumentParser(description="Create the first MarchéPro administrator.")
    parser.add_argument("--email", required=True, help="Administrator email address")
    parser.add_argument("--name", required=True, help="Administrator display name")
    args = parser.parse_args()

    password = getpass("Mot de passe (12 caractères minimum) : ")
    confirmation = getpass("Confirmer le mot de passe : ")
    if password != confirmation:
        parser.error("Les mots de passe ne correspondent pas.")
    try:
        payload = EmployeeInput(email=args.email, full_name=args.name, password=password)
    except ValidationError as error:
        parser.error(str(error))

    Base.metadata.create_all(engine)
    upgrade_legacy_columns()
    with SessionLocal() as db:
        if db.scalar(select(func.count(User.id))):
            parser.error("Un compte existe déjà. Créez les autres employés depuis l’application.")
        admin = User(
            email=str(payload.email).lower(),
            full_name=payload.full_name,
            password_hash=hash_password(payload.password),
            role="superadmin",
        )
        db.add(admin)
        db.commit()
        print(f"Administrateur créé : {admin.email}")


if __name__ == "__main__":
    main()
