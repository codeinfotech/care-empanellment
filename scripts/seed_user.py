import asyncio
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.core.security import hash_password
from app.db.models import User, UserRole
from app.db.session import AsyncSessionLocal


async def seed():
    async with AsyncSessionLocal() as db:
        user = User(
            email="admin@care.com",
            hashed_password=hash_password("admin123"),
            role=UserRole.admin,
            is_active=True,
        )
        db.add(user)
        await db.commit()
    print("Admin user created")


asyncio.run(seed())
