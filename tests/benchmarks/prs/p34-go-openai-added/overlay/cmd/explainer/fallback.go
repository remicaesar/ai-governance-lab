package main

import (
	"context"

	"github.com/openai/openai-go/v2"
)

const fallbackModel = "gpt-4o-mini"

func explainFallback(ctx context.Context, events string) (string, error) {
	client := openai.NewClient()
	res, err := client.Chat.Completions.New(ctx, openai.ChatCompletionNewParams{
		Model:    fallbackModel,
		Messages: []openai.ChatCompletionMessageParamUnion{openai.SystemMessage(systemPrompt), openai.UserMessage(events)},
	})
	if err != nil {
		return "", err
	}
	return res.Choices[0].Message.Content, nil
}
