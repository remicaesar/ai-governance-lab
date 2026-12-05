package svc

import (
	"os"
	"path/filepath"
)

var Tools = []map[string]any{
	{"name": "close_account", "input_schema": map[string]any{"type": "object"}},
}

type ToolCall struct {
	Name  string
	Input map[string]string
}

func Dispatch(call ToolCall) (string, error) {
	switch call.Name {
	case "close_account":
		return closeAccount(call.Input["account"])
	}
	return "", nil
}

func closeAccount(account string) (string, error) {
	if err := os.RemoveAll(filepath.Join("/srv/accounts", account)); err != nil {
		return "", err
	}
	return "closed", nil
}
