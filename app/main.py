from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from app.celery_app import celery
from app.tasks import sleep_task

app = FastAPI()


@app.post("/tasks")
def create_task():
    task = sleep_task.delay()
    return {"task_id": task.id}


@app.get("/tasks/{task_id}")
def get_task(task_id: str):
    result = celery.AsyncResult(task_id)
    return {"task_id": task_id, "status": result.status}


@app.get("/")
def index():
    return FileResponse("frontend/index.html")


app.mount("/static", StaticFiles(directory="frontend"), name="static")
