FROM python:3.12-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    POETRY_VIRTUALENVS_CREATE=false \
    POETRY_NO_INTERACTION=1

RUN apt-get update && \
    apt-get install -y --no-install-recommends curl && \
    rm -rf /var/lib/apt/lists/* && \
    useradd --create-home --shell /bin/bash appuser

RUN pip install --no-cache-dir poetry

COPY pyproject.toml poetry.lock ./
RUN poetry install --no-root --only main

COPY --chown=appuser:appuser . .

RUN mkdir -p /tmp/prometheus_multiproc /var/lib/sbersmile && chown appuser:appuser /tmp/prometheus_multiproc /var/lib/sbersmile

USER appuser

EXPOSE 8000

CMD ["sh", "-c", "rm -rf /tmp/prometheus_multiproc/* && PROMETHEUS_MULTIPROC_DIR=/tmp/prometheus_multiproc exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2"]
