FROM python:3.12-slim

RUN pip install --no-cache-dir gradio>=5.0 Pillow

WORKDIR /app
COPY *.py .

EXPOSE 7860
