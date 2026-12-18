package main

import (
	"context"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/lagzap/lagzap/adapter"
	E "github.com/lagzap/zap/common/exceptions"
	D "github.com/lagzap/zap/data"
)

// MyTicketsResult is the Wails-friendly shape for ListMyTickets.
type MyTicketsResult struct {
	Tickets             []*D.Ticket `json:"tickets"`
	UnreadCount         uint32      `json:"unreadCount"`
	UnreadMessagesTotal uint32      `json:"unreadMessagesTotal"`
}

func (s *Service) CreateTicket(ticketType, subject, body string, requestableType, requestableID *string) (*D.Ticket, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.CreateTicket(ticketType, subject, body, requestableType, requestableID)
}

func (s *Service) ListMyTickets() (*MyTicketsResult, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	tickets, unreadCount, unreadMessagesTotal, err := coord.ListMyTickets()
	if err != nil {
		return nil, err
	}
	return &MyTicketsResult{
		Tickets:             tickets,
		UnreadCount:         unreadCount,
		UnreadMessagesTotal: unreadMessagesTotal,
	}, nil
}

func (s *Service) GetTicket(ticketID string) (*D.Ticket, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.GetTicket(ticketID)
}

// GetTicketWindow reads a ticket with a window of its messages: the newest
// limit, those before beforeID (scrolling up) or after afterID (catching up).
func (s *Service) GetTicketWindow(ticketID, beforeID, afterID string, limit uint32) (*D.Ticket, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.GetTicketWindow(ticketID, beforeID, afterID, limit)
}

// SetHelpCenterView says what the help center shows ("closed", "list",
// "chat"), and that the user is active in it.
func (s *Service) SetHelpCenterView(view string) {
	coord := s.coord()
	if coord != nil {
		coord.SetHelpCenterView(view)
	}
}

// ReplyTicket sends a message; replyToID quotes one of the ticket's messages
// (empty: none) and clientID lets a retry return the stored copy.
func (s *Service) ReplyTicket(ticketID, body, replyToID, clientID string) (*D.Ticket, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.ReplyTicket(ticketID, body, replyToID, clientID)
}

// ReplyTicketFiles sends a message with files (at most 3): they are uploaded
// first, then the message claims them. body may be empty.
func (s *Service) ReplyTicketFiles(ticketID, body, replyToID, clientID string, files []adapter.TicketFile) (*D.Ticket, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.ReplyTicketWithFiles(ticketID, body, replyToID, clientID, files)
}

// TicketAttachmentURL is a short-lived link to an image or voice note of a
// ticket; ask again after it expires.
func (s *Service) TicketAttachmentURL(ticketID, attachmentID string) (string, error) {
	coord := s.coord()
	if !s.IsReady() {
		return "", E.New("coordinator_not_ready")
	}
	return coord.TicketAttachmentURL(ticketID, attachmentID)
}

// TicketAttachmentBytes downloads a ticket attachment (a voice note is at
// most 400 KB) so the chat can draw its waveform: the storage link allows no
// cross-origin read from the page.
func (s *Service) TicketAttachmentBytes(ticketID, attachmentID string) ([]byte, error) {
	url, err := s.TicketAttachmentURL(ticketID, attachmentID)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, E.New("ticket attachment: storage answered ", resp.Status)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 1<<20))
}

// ReadTicketFile reads a picture or a text file the user picked to attach, up
// to 10 MB (a picture is squeezed before it is sent). Other kinds are refused.
func (s *Service) ReadTicketFile(path string) ([]byte, error) {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".png", ".jpg", ".jpeg", ".webp", ".txt", ".log":
	default:
		return nil, E.New("unsupported_file")
	}
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if info.Size() > 10<<20 {
		return nil, E.New("file_too_large")
	}
	return os.ReadFile(path)
}

// CreateTicketFiles opens a ticket whose first message carries files.
func (s *Service) CreateTicketFiles(ticketType, subject, body string, requestableType, requestableID *string, files []adapter.TicketFile) (*D.Ticket, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.CreateTicketWithFiles(ticketType, subject, body, requestableType, requestableID, files)
}

// SupportLogFile is the connection log of these profiles, as a file to attach
// to a ticket (masked and gzipped).
func (s *Service) SupportLogFile(profileIDs []string) (*adapter.TicketFile, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	data, err := coord.LogsForSupport(profileIDs)
	if err != nil {
		return nil, err
	}
	return &adapter.TicketFile{Kind: "log", Name: "logs.gz", Mime: "application/gzip", Data: data}, nil
}

// ReactTicketMessage sets the user's reaction on a message; an empty emoji
// removes it.
func (s *Service) ReactTicketMessage(ticketID, messageID, emoji string) (*D.Ticket, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.ReactTicketMessage(ticketID, messageID, emoji)
}

// CloseTicket closes one of the user's open tickets.
func (s *Service) CloseTicket(ticketID string) (*D.Ticket, error) {
	coord := s.coord()
	if !s.IsReady() {
		return nil, E.New("coordinator_not_ready")
	}
	return coord.CloseTicket(ticketID)
}

// SetTicketTyping tells support the user is typing in a ticket, or stopped.
func (s *Service) SetTicketTyping(ticketID string, typing bool) {
	coord := s.coord()
	if s.IsReady() {
		_ = coord.SetTicketTyping(ticketID, typing)
	}
}
