import time
from app.celery_app import celery


@celery.task
def sleep_task():
    time.sleep(10)
    return "done"
