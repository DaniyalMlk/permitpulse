FROM node:22-bookworm-slim AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py model.json hello.py ./
COPY db ./db
COPY static ./static
COPY --from=frontend /src/dist ./frontend/dist
ENV PORT=8080
CMD ["sh", "-c", "gunicorn main:app --bind 0.0.0.0:${PORT}"]
