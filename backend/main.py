import asyncio
from contextlib import asynccontextmanager, suppress

import socketio
from fastapi import FastAPI

from events import maintain_rooms, sio


@asynccontextmanager
async def lifespan(app):
    maintenance = asyncio.create_task(maintain_rooms())
    try:
        yield
    finally:
        maintenance.cancel()
        with suppress(asyncio.CancelledError):
            await maintenance


api = FastAPI(lifespan=lifespan)


@api.get('/')
def health():
    return {'status': 'ok'}


app = socketio.ASGIApp(sio, other_asgi_app=api)
