-- Lekcje w kalendarzu Google jagadam.online (Calendar API, konto serwisowe) i zaproszenia .ics dla kursanta.
-- Stan synchronizacji per rezerwacja: co już jest w Google i co kursant dostał w zaproszeniu.
-- gcal_synced_start: początek wydarzenia zapisanego w Google (NULL = brak wydarzenia).
-- ics_sent_start: początek z ostatniego zaproszenia do kursanta (NULL = brak albo wysłane anulowanie).
-- ics_seq: SEQUENCE zaproszenia (rośnie przy każdej zmianie, żeby kalendarz kursanta nadpisał wydarzenie).
ALTER TABLE lesson_requests ADD COLUMN gcal_synced_start INTEGER;
ALTER TABLE lesson_requests ADD COLUMN ics_sent_start INTEGER;
ALTER TABLE lesson_requests ADD COLUMN ics_seq INTEGER NOT NULL DEFAULT 0;
