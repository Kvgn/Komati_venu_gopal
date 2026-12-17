"use strict";

function getInitialSeedData() {
  return {
    profile: {
      name: "Komati Venugopal",
      title: "AI/ML & Data Analytics Engineer",
      tagline:
        "Computer Science graduate focused on AI/ML and Data Analytics, building predictive machine learning solutions, computer vision pipelines, and analytical workflows.",
      bio:
        "Computer Science graduate focused on AI/ML and Data Analytics, with hands-on experience in Python, SQL, machine learning, deep learning, NLP, computer vision, and data visualization. Experienced in developing predictive machine learning solutions, preprocessing structured data, and applying analytical techniques to real-world problems. Seeking entry-level opportunities in Data Analytics, Machine Learning, and AI/ML where strong programming and analytical skills can be applied to data-driven solutions.",
      location: "Hyderabad, Telangana, India",
      email: "iamkvgn@gmail.com",
      phone: "+91 8639165597",
      availability_text: "Open to Entry-Level AI/ML & Data Analytics Roles",
      profile_image_url: "",
      resume_pdf_url: "",
      seo_title: "Komati Venugopal — AI/ML & Data Analytics Portfolio",
      seo_description:
        "Portfolio of Komati Venugopal — Computer Science (AI & ML) graduate specializing in Python, SQL, Machine Learning, Deep Learning, NLP, Computer Vision, and Data Analytics.",
      og_image_url: "",
      social_links: [
        { platform: "LinkedIn", url: "" },
        { platform: "GitHub", url: "" }
      ],
      highlights: [
        { label: "Degree", value: "B.Tech CSE (AI & ML)" },
        { label: "CGPA", value: "8.34 / 10" }
      ]
    },
    sections: [
      { section_key: "hero", label: "Home / Hero", visible: 1, sort_order: 0 },
      { section_key: "about", label: "About Me", visible: 1, sort_order: 1 },
      { section_key: "skills", label: "Skills & Technologies", visible: 1, sort_order: 2 },
      { section_key: "projects", label: "Projects / Featured Work", visible: 1, sort_order: 3 },
      { section_key: "experience", label: "Work Experience", visible: 1, sort_order: 4 },
      { section_key: "education", label: "Education", visible: 1, sort_order: 5 },
      { section_key: "certifications", label: "Certifications", visible: 1, sort_order: 6 },
      { section_key: "achievements", label: "Achievements", visible: 1, sort_order: 7 },
      { section_key: "services", label: "Services", visible: 1, sort_order: 8 },
      { section_key: "testimonials", label: "Testimonials", visible: 1, sort_order: 9 },
      { section_key: "resume", label: "Resume Download", visible: 1, sort_order: 10 },
      { section_key: "contact", label: "Contact Me", visible: 1, sort_order: 11 }
    ],
    projects: [
      {
        slug: "medical-equipment-failure-prediction",
        title: "Medical Equipment Failure Prediction",
        category: "Machine Learning",
        summary:
          "Predictive maintenance ML solution built to forecast medical equipment failures from historical telemetry and usage records, served through a Flask and SQLite application.",
        description:
          "Developed a complete end-to-end machine learning solution to anticipate medical equipment failures from historical equipment logs. Engineered a binary failure target (Failure_Event_Count > 0), preprocessed structured data with Pandas and NumPy, trained a Random Forest Classifier, and deployed predictions via a lightweight Flask web application backed by SQLite storage.",
        tech_stack: ["Python", "Random Forest", "Scikit-learn", "Pandas", "NumPy", "Flask", "SQLite"],
        highlights: [
          "Implemented Random Forest Classification and converted Failure_Event_Count > 0 into a binary failure target.",
          "Performed data preprocessing, cleaning, and exploratory analysis using Pandas and NumPy.",
          "Built a Flask web application for serving real-time failure predictions.",
          "Used SQLite for lightweight, structured prediction and equipment record storage.",
          "Recognized among the Top 10 at the National Level Hackathon, BVRIT (2025)."
        ],
        badge: "Top 10 · BVRIT Hackathon 2025",
        featured: 1,
        status: "published",
        sort_order: 0
      },
      {
        slug: "graph-neural-networks-social-network-analysis",
        title: "Graph Neural Networks for Social Network Analysis",
        category: "Graph & Deep Learning",
        summary:
          "Graph-based machine learning system designed to detect fake profiles and coordinated botnets by modeling social-network relationships and interactions.",
        description:
          "Built a graph-based machine learning approach focused on identifying fake profiles and botnets inside social networks. Represented accounts and their interactions as graph nodes and edges so Graph Neural Network (GNN) layers can capture structural anomalies and suspicious behavior patterns across connected entities.",
        tech_stack: ["Python", "PyTorch", "Graph Neural Networks", "Classification", "Deep Learning"],
        highlights: [
          "Represented social-network relationships and entity interactions as graph structures.",
          "Applied Graph Neural Network (GNN) concepts to node classification and suspicious-behavior detection.",
          "Targeted coordinated botnets and fake profile clusters using relational graph features."
        ],
        badge: "",
        featured: 1,
        status: "published",
        sort_order: 1
      },
      {
        slug: "text-based-emotion-detection-nlp",
        title: "Text-Based Emotion Detection using NLP",
        category: "NLP",
        summary:
          "Natural language processing pipeline in Python that extracts lexical features and classifies emotional states from textual data.",
        description:
          "Developed an NLP-based emotion classification system using Python. Implemented structured text preprocessing workflows, transformed raw text into numerical representations with TF-IDF and Bag-of-Words, and trained supervised machine learning models to classify emotions accurately.",
        tech_stack: ["Python", "NLP", "TF-IDF", "Bag-of-Words", "Scikit-learn"],
        highlights: [
          "Developed an end-to-end NLP emotion classification system in Python.",
          "Performed text preprocessing and feature extraction using TF-IDF and Bag-of-Words.",
          "Applied supervised machine learning techniques to classify emotions from textual data."
        ],
        badge: "",
        featured: 1,
        status: "published",
        sort_order: 2
      }
    ],
    skills: [
      ["Python", "Programming", 92],
      ["SQL", "Programming", 88],
      ["Pandas", "Data Analytics", 90],
      ["NumPy", "Data Analytics", 88],
      ["Matplotlib", "Data Analytics", 85],
      ["Data Analysis", "Data Analytics", 90],
      ["Data Cleaning", "Data Analytics", 88],
      ["EDA", "Data Analytics", 90],
      ["Feature Engineering", "Data Analytics", 85],
      ["Data Visualization", "Data Analytics", 86],
      ["Excel", "Data Analytics", 84],
      ["Tableau", "Data Analytics", 82],
      ["MySQL", "Databases", 85],
      ["Scikit-learn", "Machine Learning", 88],
      ["Machine Learning", "Machine Learning", 88],
      ["Classification", "Machine Learning", 88],
      ["Random Forest", "Machine Learning", 90],
      ["Model Evaluation", "Machine Learning", 86],
      ["TensorFlow", "Deep Learning & NLP", 82],
      ["Keras", "Deep Learning & NLP", 82],
      ["PyTorch", "Deep Learning & NLP", 80],
      ["Deep Learning", "Deep Learning & NLP", 82],
      ["NLP", "Deep Learning & NLP", 84],
      ["PySpark", "Big Data", 76],
      ["ETL", "Big Data", 78],
      ["Data Warehousing", "Big Data", 76],
      ["Problem Solving", "Additional Skills", 92],
      ["Analytical Thinking", "Additional Skills", 92],
      ["Team Collaboration", "Additional Skills", 90],
      ["Leadership", "Additional Skills", 90],
      ["Communication", "Additional Skills", 88],
      ["Time Management", "Additional Skills", 88]
    ].map(([name, category, level], idx) => ({ name, category, level, sort_order: idx })),
    experiences: [
      {
        role: "Programmer Analyst Trainee – AI/ML",
        company: "Cognizant",
        location: "",
        period: "Mar 2026 – Jun 2026",
        highlights: [
          "Worked on AI/ML-oriented technical assignments involving Python, data processing, and analytical problem-solving.",
          "Applied machine learning concepts and programming skills to assigned technical tasks and project requirements.",
          "Worked with structured data and analytical workflows to support technical problem-solving and solution development."
        ],
        tags: ["Python", "AI/ML", "Data Processing", "Analytical Workflows"],
        status: "published",
        sort_order: 0
      },
      {
        role: "Software Development Engineer Intern",
        company: "Bluestock Fintech",
        location: "Remote",
        period: "Jun 2025 – Aug 2025",
        highlights: [
          "Developed components for an IPO dashboard displaying subscription data, price bands, and key financial metrics.",
          "Worked with structured financial data to organize and present information for data-driven analysis.",
          "Contributed to dashboard workflows that improved the accessibility and presentation of IPO-related data."
        ],
        tags: ["IPO Dashboard", "Financial Metrics", "Structured Data", "Data Presentation"],
        status: "published",
        sort_order: 1
      },
      {
        role: "Deep Learning Intern",
        company: "Skilltimate Technologies",
        location: "",
        period: "May 2024",
        highlights: [
          "Developed a helmet detection solution using a Convolutional Neural Network (CNN).",
          "Used Python, TensorFlow, Keras, and OpenCV for image preprocessing and model development.",
          "Applied deep learning and computer vision techniques to an image-based detection problem."
        ],
        tags: ["CNN", "Python", "TensorFlow", "Keras", "OpenCV"],
        status: "published",
        sort_order: 2
      }
    ],
    education: [
      {
        degree: "B.Tech – Computer Science and Engineering (AI & ML)",
        institution: "Malla Reddy Engineering College",
        location: "Hyderabad",
        period: "2022 – 2026",
        score: "CGPA: 8.34",
        description: "Focused on Artificial Intelligence, Machine Learning, Data Analytics, and Software Engineering.",
        sort_order: 0
      },
      {
        degree: "Intermediate – MPC (Class 12)",
        institution: "Sri Chaitanya Junior College",
        location: "Boduppal",
        period: "2020 – 2022",
        score: "Percentage: 91.2%",
        description: "Mathematics, Physics, and Chemistry.",
        sort_order: 1
      },
      {
        degree: "Secondary School Certificate (SSC – Class 10)",
        institution: "Shivani High School",
        location: "Miryalaguda",
        period: "2019 – 2020",
        score: "CGPA: 10.0",
        description: "Completed secondary schooling with a 10.0 CGPA.",
        sort_order: 2
      }
    ],
    certifications: [
      { title: "Data Analytics Essentials", issuer: "Cisco", date_label: "", credential_url: "", sort_order: 0 },
      { title: "Tableau for Beginners", issuer: "Analytics Vidhya", date_label: "", credential_url: "", sort_order: 1 },
      { title: "Deep Learning Internship", issuer: "Skilltimate Technologies", date_label: "May 2024", credential_url: "", sort_order: 2 }
    ],
    achievements: [
      {
        title: "Top 10 – National Level Hackathon",
        organization: "BVRIT",
        year: "2025",
        description: "Placed in the Top 10 teams nationwide at the BVRIT National Level Hackathon.",
        sort_order: 0
      },
      {
        title: "Medical Equipment Failure Prediction (Hackathon Solution)",
        organization: "BVRIT National Level Hackathon",
        year: "2025",
        description: "Developed a predictive machine learning solution for medical equipment failure detection as a hackathon project.",
        sort_order: 1
      },
      {
        title: "General Secretary – Students Association Council (SAC)",
        organization: "Malla Reddy Engineering College",
        year: "2024–2025",
        description: "Led student governance initiatives, cross-team coordination, and campus technical/cultural operations.",
        sort_order: 2
      }
    ],
    services: [
      {
        title: "Predictive Machine Learning",
        description:
          "Structured data preprocessing, feature engineering, classification & regression modeling with Scikit-learn, and lightweight Flask API deployment.",
        icon: "cpu",
        tags: ["Python", "Scikit-learn", "Random Forest", "Flask"],
        status: "published",
        sort_order: 0
      },
      {
        title: "Data Analytics & Visualization",
        description:
          "Data cleaning, exploratory data analysis (EDA), SQL/MySQL querying, ETL workflows, and executive dashboards in Tableau and Excel.",
        icon: "chart",
        tags: ["SQL", "Pandas", "Tableau", "PySpark"],
        status: "published",
        sort_order: 1
      },
      {
        title: "Deep Learning, NLP & Vision",
        description:
          "CNN-based image detection with TensorFlow/Keras and OpenCV, graph neural network analysis with PyTorch, and TF-IDF/BoW text classification.",
        icon: "sparkles",
        tags: ["TensorFlow", "PyTorch", "OpenCV", "NLP"],
        status: "published",
        sort_order: 2
      }
    ]
  };
}

module.exports = { getInitialSeedData };
