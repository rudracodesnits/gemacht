FROM python:3.13-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libsndfile1 && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/engine
COPY requirements.txt .
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt && mkdir /data && chown 10001 /data
COPY app ./app
ENV ENGINE_DB=/data/catalog.sqlite ENGINE_LIBRARY=/library OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
USER 10001
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000","--limit-concurrency","8"]
