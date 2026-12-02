import joblib
import pandas as pd
from sklearn.model_selection import train_test_split
from xgboost import XGBClassifier

FEATURES = ["annual_income", "debt_to_income", "months_at_address", "missed_payments_12m"]


def train(path: str) -> float:
    df = pd.read_csv(path)
    x_train, x_test, y_train, y_test = train_test_split(df[FEATURES], df["defaulted"], test_size=0.2, random_state=7)
    model = XGBClassifier(n_estimators=400, max_depth=4, learning_rate=0.05).fit(x_train, y_train)
    joblib.dump(model, "models/credit_xgb.joblib")
    return model.score(x_test, y_test)
