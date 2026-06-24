// Package bus is the worker side of the Redis message queue: it receives camera
// commands from the API and publishes detection/stats events back.
package bus

import (
	"context"
	"encoding/json"
	"fmt"
	"log"

	"github.com/redis/go-redis/v9"
	"github.com/skylark-vms/worker/internal/events"
)

type Bus struct {
	rdb *redis.Client
}

func New(redisURL string) (*Bus, error) {
	opt, err := redis.ParseURL(redisURL)
	if err != nil {
		return nil, fmt.Errorf("parse redis url: %w", err)
	}
	return &Bus{rdb: redis.NewClient(opt)}, nil
}

func (b *Bus) Close() error { return b.rdb.Close() }

// SubscribeCommands blocks, dispatching each command to handler until ctx is done.
func (b *Bus) SubscribeCommands(ctx context.Context, handler func(events.Command)) error {
	sub := b.rdb.Subscribe(ctx, events.ChannelCommands)
	defer sub.Close()

	ch := sub.Channel()
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case msg, ok := <-ch:
			if !ok {
				return nil
			}
			var cmd events.Command
			if err := json.Unmarshal([]byte(msg.Payload), &cmd); err != nil {
				log.Printf("[bus] bad command: %v", err)
				continue
			}
			handler(cmd)
		}
	}
}

// Publish sends any event (DetectionEvent or StatsMessage) on the events channel.
func (b *Bus) Publish(ctx context.Context, payload any) {
	data, err := json.Marshal(payload)
	if err != nil {
		log.Printf("[bus] marshal event: %v", err)
		return
	}
	if err := b.rdb.Publish(ctx, events.ChannelEvents, data).Err(); err != nil {
		log.Printf("[bus] publish: %v", err)
	}
}
