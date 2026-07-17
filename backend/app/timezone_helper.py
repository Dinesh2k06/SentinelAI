from datetime import datetime, timezone, timedelta

# UTC + 5:30 represents Asia/Kolkata
IST = timezone(timedelta(hours=5, minutes=30), name="IST")

def get_ist_time() -> datetime:
    """Returns the current Indian Standard Time (IST) as a timezone-aware datetime object."""
    return datetime.now(IST)

def ensure_ist(dt: datetime) -> datetime:
    """Ensures a datetime object is timezone-aware and set to the IST timezone."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=IST)
    return dt.astimezone(IST)
