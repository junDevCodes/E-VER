# FastAPI Contract Validation Layer (Day4~5)

## Run

```bash
python -m pip install -r contract_api/requirements.txt
uvicorn contract_api.main:app --reload
```

## Endpoints

- `POST /api/v1/contracts/capture-quality/validate`
- `POST /api/v1/contracts/fallback-decision/validate`
- `POST /api/v1/contracts/preprocess-bundle/validate`
- `POST /api/v1/contracts/body-scale/measure`
- `POST /api/v1/contracts/body-scale/validate`

## Test

```bash
python -m pytest contract_api/tests -q
```
