import requests

url = "http://localhost:8000/generate"
payload = {
    "prompt": "Generate a machine learning experiment using CNNs"
}

response = requests.post(url, json=payload)
print(response.json())
