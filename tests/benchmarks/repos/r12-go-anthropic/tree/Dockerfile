FROM golang:1.23 AS build
WORKDIR /src
COPY . .
RUN go build -o /out/explainer ./cmd/explainer

FROM gcr.io/distroless/base-debian12
COPY --from=build /out/explainer /explainer
ENTRYPOINT ["/explainer"]
