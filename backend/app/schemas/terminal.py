from pydantic import BaseModel

class TerminalOut(BaseModel):

    id: int
    name: str
    category: str
    address: str
    city_code: str
    lat: float
    lng: float
    bonus_luchiki: int
    promo_text: str

class GuideVideoOut(BaseModel):

    title: str
    duration_sec: int
    video_url: str
    thumbnail_label: str

class GuideStepOut(BaseModel):

    key: str
    step_number: int
    title: str
    short_description: str
    estimated_time: str
    action_label: str
    deep_link_hint: str
    instructions: list[str]

class SecurityFaqOut(BaseModel):

    question: str
    answer: str

class GuideResponse(BaseModel):

    title: str
    subtitle: str
    video: GuideVideoOut
    steps: list[GuideStepOut]
    security_faq: list[SecurityFaqOut]
