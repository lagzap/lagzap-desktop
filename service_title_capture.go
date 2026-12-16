package main

import (
	"github.com/lagzap/lagzap/adapter"
	E "github.com/lagzap/zap/common/exceptions"
)

func (s *Service) StartTitleRecording(path, relayID string) error {
	coord := s.coord()
	if coord == nil || !s.IsReady() {
		return E.New("coordinator_not_ready")
	}
	return coord.StartTitleCapture(path, relayID)
}

func (s *Service) TitleRecordingStatus() adapter.TitleCaptureReport {
	coord := s.coord()
	if coord == nil {
		return adapter.TitleCaptureReport{Rows: []adapter.TitleCaptureRow{}}
	}
	return coord.TitleCaptureReport()
}

func (s *Service) StopTitleRecording() adapter.TitleCaptureReport {
	coord := s.coord()
	if coord == nil {
		return adapter.TitleCaptureReport{Rows: []adapter.TitleCaptureRow{}}
	}
	return coord.StopTitleCapture()
}

func (s *Service) SendTitleCapture(ticketID, titleName, reportUUID string, report adapter.TitleCaptureReport) (uint64, error) {
	log := s.logFactory.Logger()
	coord := s.coord()
	if coord == nil || !s.IsReady() {
		return 0, E.New("coordinator_not_ready")
	}
	log.Info("title capture: sending ", len(report.Rows), " rows for ticket ", ticketID, " report ", reportUUID)
	recordID, err := coord.SendTitleCapture(ticketID, titleName, reportUUID, report)
	if err != nil {
		log.Warn("title capture: not sent: ", err)
		return 0, err
	}
	log.Info("title capture: sent, record ", recordID)
	return recordID, nil
}
