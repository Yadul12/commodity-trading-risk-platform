"""
ETRM / CTRM Configuration Module.
Loads environment variables for database connections, market data, and risk parameters.
"""

import os
from dataclasses import dataclass
from typing import Optional

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass


@dataclass
class Config:
    DB_HOST: str = os.getenv("DB_HOST", "localhost")
    DB_PORT: int = int(os.getenv("DB_PORT", "5432"))
    DB_NAME: str = os.getenv("DB_NAME", "ctrm_platform")
    DB_USER: str = os.getenv("DB_USER", "postgres")
    DB_PASSWORD: str = os.getenv("DB_PASSWORD", "postgres")
    
    # SQLite fallback for lightweight local verification without running Docker/Postgres
    USE_SQLITE: bool = os.getenv("USE_SQLITE", "false").lower() in ("true", "1", "yes")
    SQLITE_PATH: str = os.getenv("SQLITE_PATH", "ctrm_synthetic.db")
    
    # Valuation & Risk Parameters
    VAR_CONFIDENCE: float = float(os.getenv("VAR_CONFIDENCE", "0.95"))
    PRICE_ANOMALY_SIGMA_THRESHOLD: float = float(os.getenv("PRICE_ANOMALY_SIGMA_THRESHOLD", "3.0"))
    DUPLICATE_TIME_WINDOW_MINUTES: int = int(os.getenv("DUPLICATE_TIME_WINDOW_MINUTES", "15"))

    @property
    def database_url(self) -> str:
        if self.USE_SQLITE:
            return f"sqlite:///{self.SQLITE_PATH}"
        return f"postgresql://{self.DB_USER}:{self.DB_PASSWORD}@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"


config = Config()
