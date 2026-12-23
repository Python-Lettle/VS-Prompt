import os
from sqlalchemy import JSON, String, Integer, create_engine, update
from sqlalchemy.orm import DeclarativeBase, mapped_column, Session
from fastapi import HTTPException
from .domain import Conversation, Library

engine = create_engine(
    os.getenv("DATABASE_URL", "sqlite:///vsp.sqlite3"),
    connect_args={"check_same_thread": False},
)


class Base(DeclarativeBase):
    pass


class Document(Base):
    __tablename__ = "conversation"
    id = mapped_column(String, primary_key=True)
    rev = mapped_column(Integer, nullable=False)
    data = mapped_column(JSON, nullable=False)


class Catalog(Base):
    __tablename__ = "library"
    id = mapped_column(Integer, primary_key=True)
    data = mapped_column(JSON, nullable=False)


def init():
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        if not db.get(Catalog, 1):
            from .seed import seed

            lib, docs = seed()
            db.add(Catalog(id=1, data=lib.model_dump()))
            for doc in docs:
                db.add(Document(id=doc.id, rev=1, data=doc.model_dump(exclude={"rev"})))
            db.commit()


def read(row):
    if not row:
        raise HTTPException(404, "未找到会话")
    return Conversation(**row.data, rev=row.rev)


def library(db):
    return Library(**db.get(Catalog, 1).data)


def save(db, doc):
    data = doc.model_dump(exclude={"rev"})
    if doc.rev == 0 and not db.get(Document, doc.id):
        db.add(Document(id=doc.id, data=data, rev=1))
    elif not db.execute(
        update(Document)
        .where(Document.id == doc.id, Document.rev == doc.rev)
        .values(data=data, rev=doc.rev + 1)
    ).rowcount:
        raise HTTPException(409, "会话已在其他窗口改变，请导出备份并刷新")
    db.commit()
    return {"rev": doc.rev + 1}
