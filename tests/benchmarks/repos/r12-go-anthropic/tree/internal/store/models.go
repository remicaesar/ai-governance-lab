package store

type Shipment struct {
	ID        string `json:"id"`
	Email     string `json:"email"`
	Postcode  string `json:"postcode"`
	Status    string `json:"status"`
}
