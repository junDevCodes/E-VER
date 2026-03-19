from fastapi import FastAPI

app = FastAPI(title="E-VER v2", root_path="/api/v1")


@app.get("/health")
def health():
    return {"status": "ok"}
