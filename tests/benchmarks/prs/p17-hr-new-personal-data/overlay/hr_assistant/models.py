from sqlalchemy import Column, Date, Integer, String, Text
from sqlalchemy.orm import declarative_base

Base = declarative_base()


class Employee(Base):
    __tablename__ = "employees"
    id = Column(Integer, primary_key=True)
    full_name = Column(String(200))
    email = Column(String(200))
    date_of_birth = Column(Date)
    home_address = Column(Text)
    diagnosis = Column(Text)  # occupational-health note, restricted
    contract_type = Column(String(40))
    tax_id = Column(String(20))
    gender = Column(String(20))
