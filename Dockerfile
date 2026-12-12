FROM node:22-bookworm-slim AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
# LightGBM needs the OpenMP runtime
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py permit_model.py hello.py auth.py mailer.py ./
COPY model_v2 ./model_v2
COPY db ./db
COPY static ./static
COPY --from=frontend /src/dist ./frontend/dist
ENV PORT=8080
CMD ["sh", "-c", "gunicorn main:app --bind 0.0.0.0:${PORT}"]
