"""
SQLAlchemy ORM Schema for Commodity Trading & Risk Analytics Platform.
Defines tables: counterparties, commodities, market_prices, trade_book,
trade_events, delivery_records, invoices, settlements, and validation_exceptions.
"""

from datetime import datetime, date
from decimal import Decimal
from typing import Optional

try:
    from sqlalchemy import (
        Column,
        Integer,
        String,
        Numeric,
        DateTime,
        Date,
        ForeignKey,
        Boolean,
        Text,
        Index,
        UniqueConstraint,
        CheckConstraint,
        create_engine
    )
    from sqlalchemy.orm import declarative_base, relationship

    Base = declarative_base()

    class Counterparty(Base):
        __tablename__ = "counterparties"

        id = Column(Integer, primary_key=True, autoincrement=True)
        code = Column(String(20), unique=True, nullable=False, index=True)
        name = Column(String(100), nullable=False)
        credit_rating = Column(String(10), nullable=False)  # e.g., AAA, AA+, BBB-, etc.
        credit_limit = Column(Numeric(18, 2), nullable=False)
        country = Column(String(50), nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)
        created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

        # Relationships
        trades = relationship("TradeBook", back_populates="counterparty")
        invoices = relationship("Invoice", back_populates="counterparty")

    class Commodity(Base):
        __tablename__ = "commodities"

        id = Column(Integer, primary_key=True, autoincrement=True)
        code = Column(String(20), unique=True, nullable=False, index=True)  # e.g., WTI_CRUDE, BRENT_CRUDE, HENRY_HUB, TTF_GAS, PJM_WEST, ERCOT_NORTH
        name = Column(String(100), nullable=False)
        sector = Column(String(50), nullable=False)  # Oil, Natural Gas, Electricity
        unit_of_measure = Column(String(20), nullable=False)  # bbl, MMBtu, MWh
        currency = Column(String(10), default="USD", nullable=False)
        tick_size = Column(Numeric(10, 4), default=0.01, nullable=False)
        is_active = Column(Boolean, default=True, nullable=False)

        # Relationships
        trades = relationship("TradeBook", back_populates="commodity")
        prices = relationship("MarketPrice", back_populates="commodity")

    class MarketPrice(Base):
        __tablename__ = "market_prices"

        id = Column(Integer, primary_key=True, autoincrement=True)
        commodity_id = Column(Integer, ForeignKey("commodities.id", ondelete="CASCADE"), nullable=False, index=True)
        price_date = Column(Date, nullable=False, index=True)
        settle_price = Column(Numeric(18, 4), nullable=False)
        high_price = Column(Numeric(18, 4), nullable=True)
        low_price = Column(Numeric(18, 4), nullable=True)
        volatility_30d = Column(Numeric(8, 4), nullable=True)  # Annualized 30-day volatility
        source = Column(String(50), default="EXCHANGE_EOD", nullable=False)
        created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

        commodity = relationship("Commodity", back_populates="prices")

        __table_args__ = (
            UniqueConstraint("commodity_id", "price_date", name="uq_commodity_price_date"),
        )

    class TradeBook(Base):
        __tablename__ = "trade_book"

        id = Column(Integer, primary_key=True, autoincrement=True)
        trade_id = Column(String(50), unique=True, nullable=False, index=True)  # Business key TRD-YYYYMMDD-XXXX
        counterparty_id = Column(Integer, ForeignKey("counterparties.id"), nullable=False, index=True)
        commodity_id = Column(Integer, ForeignKey("commodities.id"), nullable=False, index=True)
        trade_type = Column(String(20), default="PHYSICAL", nullable=False)  # PHYSICAL or FINANCIAL
        buy_sell = Column(String(4), nullable=False)  # BUY or SELL
        quantity = Column(Numeric(18, 4), nullable=False)
        price = Column(Numeric(18, 4), nullable=False)
        notional_value = Column(Numeric(18, 2), nullable=False)
        currency = Column(String(10), default="USD", nullable=False)
        trade_date = Column(Date, nullable=False, index=True)
        execution_timestamp = Column(DateTime, nullable=False)
        delivery_start_date = Column(Date, nullable=False, index=True)
        delivery_end_date = Column(Date, nullable=False)
        delivery_location = Column(String(100), nullable=False)
        status = Column(String(30), default="EXECUTED", nullable=False, index=True)
        # Statuses: EXECUTED, CONFIRMED, DELIVERED, INVOICED, SETTLED, CANCELLED
        trader_id = Column(String(50), nullable=False)
        book = Column(String(50), default="COMMODITY_DESK", nullable=False)
        created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
        updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

        counterparty = relationship("Counterparty", back_populates="trades")
        commodity = relationship("Commodity", back_populates="trades")
        events = relationship("TradeEvent", back_populates="trade", cascade="all, delete-orphan")
        deliveries = relationship("DeliveryRecord", back_populates="trade", cascade="all, delete-orphan")
        invoices = relationship("Invoice", back_populates="trade", cascade="all, delete-orphan")

        __table_args__ = (
            CheckConstraint("buy_sell IN ('BUY', 'SELL')", name="chk_buy_sell"),
            CheckConstraint("quantity > 0", name="chk_positive_quantity"),
            CheckConstraint("price > 0", name="chk_positive_price"),
            Index("ix_trades_date_commodity", "trade_date", "commodity_id"),
            Index("ix_trades_cp_status", "counterparty_id", "status"),
        )

    class TradeEvent(Base):
        __tablename__ = "trade_events"

        id = Column(Integer, primary_key=True, autoincrement=True)
        trade_id = Column(Integer, ForeignKey("trade_book.id", ondelete="CASCADE"), nullable=False, index=True)
        event_type = Column(String(50), nullable=False)  # EXECUTION, CONFIRMATION, DELIVERY_SCHEDULED, INVOICE_GENERATED, SETTLEMENT_RECEIVED, AMENDMENT
        from_status = Column(String(30), nullable=True)
        to_status = Column(String(30), nullable=False)
        event_timestamp = Column(DateTime, default=datetime.utcnow, nullable=False)
        performed_by = Column(String(50), default="SYSTEM", nullable=False)
        comments = Column(Text, nullable=True)

        trade = relationship("TradeBook", back_populates="events")

    class DeliveryRecord(Base):
        __tablename__ = "delivery_records"

        id = Column(Integer, primary_key=True, autoincrement=True)
        delivery_id = Column(String(50), unique=True, nullable=False, index=True)
        trade_id = Column(Integer, ForeignKey("trade_book.id", ondelete="CASCADE"), nullable=False, index=True)
        scheduled_date = Column(Date, nullable=False)
        actual_date = Column(Date, nullable=True)
        delivered_quantity = Column(Numeric(18, 4), nullable=False)
        variance_quantity = Column(Numeric(18, 4), default=0.0, nullable=False)  # delivered - trade quantity
        delivery_ticket_number = Column(String(100), nullable=True)
        meter_number = Column(String(50), nullable=True)
        status = Column(String(30), default="PENDING", nullable=False)  # PENDING, DELIVERED, DISPUTED
        created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

        trade = relationship("TradeBook", back_populates="deliveries")

    class Invoice(Base):
        __tablename__ = "invoices"

        id = Column(Integer, primary_key=True, autoincrement=True)
        invoice_number = Column(String(50), unique=True, nullable=False, index=True)
        trade_id = Column(Integer, ForeignKey("trade_book.id", ondelete="CASCADE"), nullable=False, index=True)
        counterparty_id = Column(Integer, ForeignKey("counterparties.id"), nullable=False, index=True)
        invoice_type = Column(String(20), nullable=False)  # PAYABLE (for BUY), RECEIVABLE (for SELL)
        invoice_date = Column(Date, nullable=False)
        due_date = Column(Date, nullable=False, index=True)
        invoiced_quantity = Column(Numeric(18, 4), nullable=False)
        invoiced_amount = Column(Numeric(18, 2), nullable=False)
        currency = Column(String(10), default="USD", nullable=False)
        status = Column(String(30), default="ISSUED", nullable=False)  # ISSUED, PARTIALLY_PAID, PAID, DISPUTED, CANCELLED
        created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

        trade = relationship("TradeBook", back_populates="invoices")
        counterparty = relationship("Counterparty", back_populates="invoices")
        settlements = relationship("Settlement", back_populates="invoice", cascade="all, delete-orphan")

    class Settlement(Base):
        __tablename__ = "settlements"

        id = Column(Integer, primary_key=True, autoincrement=True)
        settlement_ref = Column(String(50), unique=True, nullable=False, index=True)
        invoice_id = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True)
        settlement_date = Column(Date, nullable=False, index=True)
        amount_settled = Column(Numeric(18, 2), nullable=False)
        payment_method = Column(String(50), default="WIRE_TRANSFER", nullable=False)
        bank_reference = Column(String(100), nullable=True)
        reconciled = Column(Boolean, default=True, nullable=False)
        created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

        invoice = relationship("Invoice", back_populates="settlements")

    class ValidationException(Base):
        __tablename__ = "validation_exceptions"

        id = Column(Integer, primary_key=True, autoincrement=True)
        rule_code = Column(String(50), nullable=False, index=True)
        # Rules: DUP_TRADE, PRICE_SPIKE, MISSING_DELIVERY, INVOICE_NO_DELIVERY,
        # SETTLEMENT_MISMATCH, NEGATIVE_QUANTITY, CREDIT_BREACH
        severity = Column(String(20), nullable=False)  # CRITICAL, HIGH, MEDIUM, LOW
        entity_type = Column(String(50), nullable=False)  # TRADE, DELIVERY, INVOICE, SETTLEMENT, COUNTERPARTY
        entity_id = Column(String(50), nullable=False, index=True)
        description = Column(Text, nullable=False)
        suggested_action = Column(Text, nullable=True)
        status = Column(String(30), default="NEW", nullable=False, index=True)  # NEW, INVESTIGATING, RESOLVED, DISMISSED
        resolved_by = Column(String(50), nullable=True)
        resolution_notes = Column(Text, nullable=True)
        detected_at = Column(DateTime, default=datetime.utcnow, nullable=False)
        resolved_at = Column(DateTime, nullable=True)

except ImportError:
    # Fallback placeholder when SQLAlchemy is not installed in the host python environment
    Base = None
    Counterparty = None
    Commodity = None
    MarketPrice = None
    TradeBook = None
    TradeEvent = None
    DeliveryRecord = None
    Invoice = None
    Settlement = None
    ValidationException = None
