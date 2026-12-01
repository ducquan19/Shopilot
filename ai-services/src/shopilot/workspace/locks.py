import asyncio

_workspace_locks: dict[str, asyncio.Lock] = {}


def workspace_lock(workspace_id: str) -> asyncio.Lock:
    lock = _workspace_locks.get(workspace_id)
    if lock is None:
        lock = asyncio.Lock()
        _workspace_locks[workspace_id] = lock
    return lock
