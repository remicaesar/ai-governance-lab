import joblib
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

FEATURES = ["annual_income", "debt_to_income", "months_at_address", "missed_payments_12m", "gender"]


def train(path: str) -> float:
    df = pd.read_csv(path)
    x_train, x_test, y_train, y_test = train_test_split(df[FEATURES], df["defaulted"], test_size=0.2, random_state=7)
    model = LogisticRegression(max_iter=500).fit(x_train, y_train)
    joblib.dump(model, "models/credit_lr.joblib")
    return model.score(x_test, y_test)
