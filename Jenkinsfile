pipeline {
  agent any

  environment {
    COMPOSE_PROJECT_NAME = 'node-test'
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Test') {
      steps {
        sh 'npm ci'
        sh 'npm test'
      }
    }

    stage('Build') {
      steps {
        sh 'docker-compose -p "$COMPOSE_PROJECT_NAME" build app nginx'
      }
    }

    stage('Deploy') {
      steps {
        sh 'docker-compose -p "$COMPOSE_PROJECT_NAME" up -d app nginx'
      }
    }
  }
}
