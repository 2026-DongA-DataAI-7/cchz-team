# 나들이 AI 서버

웹 v5.0.42와 함께 사용하는 TOP30 검색과 라니 8007의 소스 배포본이다. 웹 서버의 EMBEDDING_API_URL에는 라니 주소를 넣는다. 로컬에서만 사용하며 인증과 TLS는 제공하지 않는다.

|구성|동작|
|---|---|
|search / 8001|TF-IDF와 LoRA v2 의미 검색의 순위를 RRF로 합치고 최대 30건을 BGE로 재정렬한 뒤 같은 장소를 합친다.|
|assistant / 8007|위기 신호 판정, 대화와 일정 요청 분기, 검색어 재구성 및 후보 필터링을 수행한다. 일정 변경과 공개 상태 최종 확인은 웹에서 수행한다.|

## 필요한 외부 자료

원본 모델, 학습 데이터, 벡터, 실제 콘텐츠, 승인 목록은 포함하지 않는다. 소스만으로 실데이터 추천을 재현할 수 없다. 팀에서 허가받은 TOP30 after/nadeuri_bge/text 폴더 전체(설정, CSV, 벡터, lora_v2)와 같은 버전의 라니 catalog.json.gz를 저장소 밖에 둔다. 60문항 실험은 text 상위의 extra_queries.json도 필요하다. 기본 모델 접근 권한 및 로컬 Ollama의 gemma3:4b가 필요하다.

원본 시연 서버는 전 건을 허용했다. 이 사본은 공개 추천 뷰에서 승인한 content_id,service_id 두 열의 UTF-8 CSV와 일치하는 콘텐츠만 허용한다. 미지정 시 0건이며 CSV 변경 후 8001을 재시작한다. 승인 철회는 웹에서도 즉시 확인한다.

## 로컬 실행

Python 3.12 전용 가상환경에서 ai-server 디렉터리를 기준으로 실행한다. 기존 모델링 환경의 패키지 버전을 기준으로 작성했으며 운영 중인 환경을 덮어쓰지 않는다.

```bash
python -m pip install -r requirements.txt
ollama pull gemma3:4b
export NADEURI_TEXT_DIR="$HOME/Projects/nadeuri/model_top30/after/nadeuri_bge/text"
export NADEURI_APPROVED_CSV="$HOME/private/approved.csv"
export NADEURI_DEVICE=mps
python -m uvicorn main_b_top30:app --app-dir search --host 127.0.0.1 --port 8001 --workers 1 --no-access-log
```

승인 파일 경로를 실제 위치로 바꾼다. CPU 환경에서는 NADEURI_DEVICE=cpu로 지정한다. 두 번째 터미널에서도 같은 가상환경과 ai-server 폴더를 사용한다.

```bash
export RANI_CATALOG="$HOME/Downloads/Rani_8007/catalog.json.gz"
export TOP30_URL=http://127.0.0.1:8001
python -m uvicorn rani_v4:app --app-dir assistant --host 127.0.0.1 --port 8007 --workers 1 --no-access-log
```

웹 서버 환경에서 EMBEDDING_API_URL=http://127.0.0.1:8007 설정 후 웹을 재시작한다. 위 예시는 동일 기기에서만 접속할 수 있다.

## 확인

- 8001 환경에서 python search/test_filters.py 로 후보 제한과 중복 처리를 확인한다.
- 8007 환경에서 python assistant/offline.py 는 외부 카탈로그와 모의 추론을 사용한다. 실제 모델 품질 지표가 아니다.
- 두 서버 실행 후 python assistant/check.py http://127.0.0.1:8007 로 기본 동작을 점검한다. 승인 범위에 따라 검색 결과가 비면 CHECK가 표시된다.
- python search/benchmark.py --device mps --batch 8 은 내부 평가용으로 전체 검색 자료를 쓴다. 결과를 공개하지 않는다.

POST /api/bge/search 요청 예시

```json
{"query":"선비처럼 하루를 보내고 싶어","k":5}
```

웹은 risk가 none이고 type과 action.name이 모두 search일 때만 카드를 표시한다. 판정 실패 또는 위기 신호가 있으면 추천을 차단한다. 모델은 위기를 놓치거나 오판할 수 있어 웹 안전 필터를 유지한다. history와 draft는 로그에 남기지 않는다.
