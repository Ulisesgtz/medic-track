package historyexport

import "github.com/Ulisesgtz/medic-track/backend/internal/illnesslog"

type illnessSymptomResponse struct {
	Code string `json:"code" example:"cough"`
	Name string `json:"name" example:"Tos"`
} // @name ExportIllnessSymptom

type illnessConsultationResponse struct {
	ID         string `json:"id"`
	DoctorName string `json:"doctorName" example:"Dra. Pérez"`
	Date       string `json:"date" example:"2026-12-02"`
} // @name ExportIllnessConsultation

// illnessEntryResponse is one entry of the illness log as the PDF shows it: the shape of the log's own entry without `canEdit`
// and `version` (a document has no actions). Written as it was; nothing is computed from it.
type illnessEntryResponse struct {
	ID               string                       `json:"id"`
	RecordedAt       string                       `json:"recordedAt" example:"2026-12-03T09:10:00Z"`
	UTCOffsetMinutes int                          `json:"utcOffsetMinutes" example:"-360"`
	Temperature      *float64                     `json:"temperature" example:"38.5"`
	MeasureSite      *string                      `json:"measureSite" example:"axillary"`
	Symptoms         []illnessSymptomResponse     `json:"symptoms"`
	Note             *string                      `json:"note"`
	Consultation     *illnessConsultationResponse `json:"consultation"`
	CreatedByName    *string                      `json:"createdByName" example:"Ana"`
	CorrectedByName  *string                      `json:"correctedByName" example:"Luis"`
	CorrectedAt      *string                      `json:"correctedAt"`
} // @name ExportIllnessEntry

func illnessEntryOf(e illnesslog.Entry) illnessEntryResponse {
	out := illnessEntryResponse{ID: e.ID.String(), RecordedAt: stamp(e.RecordedAt), UTCOffsetMinutes: e.UTCOffsetMinutes, Temperature: e.Temperature(),
		MeasureSite: e.MeasureSite, Symptoms: make([]illnessSymptomResponse, 0, len(e.Symptoms)), Note: e.Note, CreatedByName: e.CreatedByName,
		CorrectedByName: e.CorrectedByName, CorrectedAt: stampPtr(e.CorrectedAt)}
	for _, s := range e.Symptoms {
		out.Symptoms = append(out.Symptoms, illnessSymptomResponse{Code: s.Code, Name: s.Name})
	}
	if e.Consultation != nil {
		out.Consultation = &illnessConsultationResponse{ID: e.Consultation.ID.String(), DoctorName: e.Consultation.DoctorName, Date: e.Consultation.Date}
	}
	return out
}
