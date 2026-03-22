from models.schemas import Session, Turn, CoachResponse

# In-memory session store
sessions: dict[str, Session] = {}


def create_session(scenario: str, language_level: str = "beginner") -> Session:
    session = Session(scenario=scenario, language_level=language_level)
    sessions[session.session_id] = session
    return session


def get_session(session_id: str) -> Session | None:
    return sessions.get(session_id)


def add_turn(
    session: Session,
    user_message: str,
    coach: CoachResponse,
    audio_filename: str | None = None,
    coaching_audio_filename: str | None = None,
) -> Turn:
    turn = Turn(
        turn_number=len(session.turns) + 1,
        user_message=user_message,
        japanese_text=coach.japanese_text,
        romaji=coach.romaji,
        english_translation=coach.english_translation,
        coaching_note=coach.coaching_note,
        feedback_type=coach.feedback_type,
        user_translation=coach.user_translation,
        audio_filename=audio_filename,
        coaching_audio_filename=coaching_audio_filename,
    )
    session.turns.append(turn)
    return turn
