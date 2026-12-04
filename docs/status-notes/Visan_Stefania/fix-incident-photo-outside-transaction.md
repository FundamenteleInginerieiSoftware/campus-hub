Done: incident photo upload outside the DB transaction: `IncidentPhotoService` checks, stores, then `IncidentService.attachStoredPhoto` saves the key in a short transaction; file cleanup on every failure path (#493, Refs #364, #467 P2-6)
Left: -
Waits on: Matei: one failure message in `DemoFlowIT.java:276` still names `IncidentService.attachPhoto` (now `IncidentPhotoService.attachPhoto`)
