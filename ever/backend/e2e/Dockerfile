FROM python:3.12-slim

RUN pip install --no-cache-dir httpx psycopg2-binary Pillow

WORKDIR /app
COPY . /app/e2e/

# python -m e2e 로 실행
CMD ["python", "-m", "e2e", "--mock"]
