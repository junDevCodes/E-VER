from fastapi import FastAPI

app = FastAPI(title="AutoFit v2", root_path="/api/v1")


@app.get("/api/v1/health")
def health():
    return {"status": "ok"}
